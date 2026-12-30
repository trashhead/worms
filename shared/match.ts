import * as C from "./constants"
import { collectCrates, newCrate, stepCrates } from "./items"
import * as P from "./physics"
import { createRandom } from "./random"
import { MAP_LAYOUT, Terrain } from "./terrain"
import type { Aim, Bear, MatchEvent, MatchState, Phase, Projectile, Species, Theme, TurnSnapshot, Weapon } from "./types"

export const SPECIES: Species[] = ["bear", "bunny", "frog", "elephant"]

const MAX_SETTLE_TICKS = C.TICK_RATE * 12
const QUIET_TICKS = 50

/**
 * The rules and physics of one match. Runs on the server only; call step() at TICK_RATE.
 * Turn-scoped things (phase, clock, projectile, input) are not persisted, so an interrupted
 * turn simply starts over from the stored state.
 */
export class Match {
  readonly terrain: Terrain
  private readonly world: P.World
  phase: Phase = "waiting"
  projectile: Projectile | null = null
  aim: Aim | null = null

  private ticksLeft = C.TURN_SECONDS * C.TICK_RATE
  private settleTicks = 0
  private quietTicks = 0
  private projectileAge = 0
  private input = { left: false, right: false }
  private events: MatchEvent[] = []

  constructor(readonly state: MatchState) {
    this.terrain = Terrain.generate(state.seed, state.craters, state.map ?? 1)
    this.world = P.createWorld(this.terrain)
  }

  static create(seed: number, seats: number[], theme: Theme = "summer"): Match {
    const random = createRandom(seed ^ 0x5eed)
    const terrain = Terrain.generate(seed)
    const total = seats.length * C.BEARS_PER_PLAYER
    const spots = findSpawns(terrain, random, total)

    const names = P.shuffle([...P.TOY_NAMES], random)
    const owners = P.shuffle(seats.flatMap((seat) => Array<number>(C.BEARS_PER_PLAYER).fill(seat)), random)
    const counts: Record<number, number> = {}
    const bears: Bear[] = spots.map((spot, id) => {
      const seat = owners[id]!
      const index = (counts[seat] = (counts[seat] ?? -1) + 1)
      return {
        id,
        seat,
        name: names[id % names.length]!,
        species: SPECIES[(index + seat) % SPECIES.length]!,
        x: spot.x,
        y: spot.y,
        vx: 0,
        vy: 0,
        hp: C.MAX_HP,
        alive: true,
        facing: spot.x < C.WORLD_WIDTH / 2 ? 1 : -1,
        grounded: true,
      }
    })

    const firstSeat = seats[Math.floor(random() * seats.length)]!
    const firstBear = bears.find((bear) => bear.seat === firstSeat)!
    return new Match({
      map: MAP_LAYOUT,
      seed,
      theme,
      craters: [],
      bears,
      turn: { number: 1, seat: firstSeat, bearId: firstBear.id, wind: P.windFor(seed, 1) },
      lastBear: { [firstSeat]: firstBear.id },
      winnerSeat: null,
      finished: false,
    })
  }

  get activeBear(): Bear {
    return this.state.bears[this.state.turn.bearId]!
  }

  get secondsLeft(): number {
    return Math.ceil(this.ticksLeft / C.TICK_RATE)
  }

  snapshot(): TurnSnapshot {
    return {
      mode: "turns",
      phase: this.phase,
      secondsLeft: this.secondsLeft,
      bears: this.state.bears,
      turn: this.state.turn,
      projectile: this.projectile,
      crates: this.state.crates ?? [],
      ammo: this.state.ammo ?? {},
      aim: this.aim,
    }
  }

  begin(): void {
    if (this.phase === "waiting" && !this.state.finished) this.phase = "aiming"
  }

  setInput(left: boolean, right: boolean): void {
    this.input = { left, right }
  }

  jump(): void {
    if (this.phase === "aiming") P.jump(this.world, this.activeBear)
  }

  setAim(aim: Aim): void {
    if (this.phase !== "aiming") return
    this.aim = P.sanitizeAim(aim)
    this.activeBear.facing = Math.cos(this.aim.angle) >= 0 ? 1 : -1
  }

  fire(aim: Aim, weapon: Weapon = "rocket"): void {
    const bear = this.activeBear
    if (this.phase !== "aiming" || !bear.alive) return
    // Swinging over somewhere else is part of moving: the turn goes on.
    if (weapon === "hook") {
      if (bear.hook) return
      this.events.push({ type: "fire", weapon })
      P.throwHook(bear, aim)
      this.aim = null
      return
    }
    if (weapon === "grenade") {
      const stock = this.state.ammo?.[bear.seat] ?? 0
      if (stock < 1) return
      this.state.ammo![bear.seat] = stock - 1
    } else weapon = "rocket"
    this.events.push({ type: "fire", weapon })
    this.projectile = P.launch(bear, aim, weapon)
    this.projectileAge = 0
    this.aim = null
    this.phase = "flying"
  }

  /** Removes every bear of a player who gives up. */
  forfeit(seat: number): MatchEvent[] {
    for (const bear of this.state.bears) if (bear.seat === seat) P.kill(bear)
    if (this.state.turn.seat === seat) this.endTurn()
    else this.checkWinner()
    return this.drain()
  }

  step(): MatchEvent[] {
    if (this.phase === "waiting" || this.state.finished) return this.drain()

    if (this.phase === "aiming") {
      P.walk(this.world, this.activeBear, Number(this.input.right) - Number(this.input.left))
      this.ticksLeft--
      if (this.ticksLeft <= 0 || !this.activeBear.alive) this.startSettling()
    }
    if (this.projectile) this.stepProjectile()
    for (const bear of this.state.bears) {
      if (bear.alive && P.stepBear(this.world, bear)) this.events.push({ type: "splash", x: bear.x, bearId: bear.id })
    }
    // A bear that fell or drowned on its own turn loses the rest of it.
    if (this.phase === "aiming" && !this.activeBear.alive) this.startSettling()

    const ammo = (this.state.ammo ??= {})
    this.state.crates = stepCrates(this.world, this.state.crates ?? [], this.events)
    this.state.crates = collectCrates(this.state.crates, this.state.bears, ammo, this.events)

    if (this.phase === "settling") {
      this.settleTicks++
      const moving = this.state.bears.some((bear) => bear.alive && !bear.grounded)
      this.quietTicks = moving ? 0 : this.quietTicks + 1
      if (this.quietTicks >= QUIET_TICKS || this.settleTicks >= MAX_SETTLE_TICKS) this.endTurn()
    }
    return this.drain()
  }

  private drain(): MatchEvent[] {
    const events = this.events
    this.events = []
    return events
  }

  private startSettling(): void {
    this.phase = "settling"
    this.aim = null
    this.settleTicks = 0
    this.quietTicks = 0
    this.input = { left: false, right: false }
  }

  private endTurn(): void {
    this.phase = "waiting"
    this.projectile = null
    for (const bear of this.state.bears) bear.hook = null
    this.aim = null
    this.input = { left: false, right: false }
    this.ticksLeft = C.TURN_SECONDS * C.TICK_RATE
    if (!this.checkWinner()) this.nextTurn()
    this.events.push({ type: "turn-over" })
  }

  private checkWinner(): boolean {
    const seats = new Set(this.state.bears.filter((bear) => bear.alive).map((bear) => bear.seat))
    if (seats.size > 1) return false
    this.state.finished = true
    this.state.winnerSeat = seats.values().next().value ?? null
    this.phase = "waiting"
    return true
  }

  private nextTurn(): void {
    const { turn, bears, lastBear } = this.state
    const seats = [...new Set(bears.map((bear) => bear.seat))].sort((a, b) => a - b)
    const alive = (seat: number) => bears.filter((bear) => bear.seat === seat && bear.alive)
    const after = seats.filter((seat) => seat > turn.seat).concat(seats.filter((seat) => seat <= turn.seat))
    const seat = after.find((candidate) => alive(candidate).length > 0)!
    const team = alive(seat)
    const bear = team.find((candidate) => candidate.id > (lastBear[seat] ?? -1)) ?? team[0]!
    lastBear[seat] = bear.id
    const number = turn.number + 1
    this.state.turn = { number, seat, bearId: bear.id, wind: P.windFor(this.state.seed, number) }
    this.maybeDropCrate(number)
  }

  private maybeDropCrate(turn: number): void {
    const crates = (this.state.crates ??= [])
    if (crates.length >= C.MAX_CRATES || createRandom(this.state.seed ^ (turn * 31337))() >= C.TURN_CRATE_CHANCE) return
    this.state.dropped = (this.state.dropped ?? 0) + 1
    crates.push(newCrate(this.state.seed, this.state.dropped))
  }

  private stepProjectile(): void {
    const rocket = this.projectile!
    const { wind, bearId } = this.state.turn
    const result =
      rocket.weapon === "grenade"
        ? P.stepGrenade(this.world, rocket, () => this.events.push({ type: "bounce", x: rocket.x, y: rocket.y }))
        : P.stepRocket(this.world, rocket, wind, this.state.bears, bearId, ++this.projectileAge, this.state.crates)
    if (result === "flying") return
    if (result === "splash") this.events.push({ type: "splash", x: rocket.x })
    else {
      const explosion = P.explode(this.world, rocket, this.state.bears)
      this.state.craters.push({ x: explosion.x, y: explosion.y, r: explosion.r })
      P.knockCrates(this.state.crates ?? [], explosion)
      this.events.push({ type: "explosion", explosion })
    }
    this.projectile = null
    this.startSettling()
  }
}

/** Picks standing spots spread over the whole map, including islands. */
function findSpawns(terrain: Terrain, random: () => number, count: number): { x: number; y: number }[] {
  const candidates = P.shuffle(P.standingSpots(terrain, C.WATER_LEVEL - 40), random)

  // Start with generous spacing and relax it until everyone fits.
  for (let spacing = 180; spacing >= 20; spacing -= 20) {
    const chosen: { x: number; y: number }[] = []
    for (const spot of candidates) {
      if (chosen.every((other) => Math.abs(other.x - spot.x) >= spacing)) chosen.push(spot)
      if (chosen.length === count) return chosen
    }
  }
  throw new Error("Could not place all bears on the map")
}

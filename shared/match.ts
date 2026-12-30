import * as C from "./constants"
import { createRandom } from "./random"
import { Terrain } from "./terrain"
import type { Aim, Bear, MatchEvent, MatchState, Phase, Projectile, Snapshot, Species, Theme } from "./types"

const SPECIES: Species[] = ["bear", "bunny", "frog", "elephant"]
const NAMES = [
  "Nalle", "Tussan", "Luddis", "Bamsing", "Fluffe", "Sudden", "Pösen", "Knopp",
  "Mysan", "Stoppe", "Flinta", "Puff", "Gosan", "Tofsen", "Muffin", "Snutte",
]

const MAX_SETTLE_TICKS = C.TICK_RATE * 12
const QUIET_TICKS = 50

/**
 * The rules and physics of one match. Runs on the server only; call step() at TICK_RATE.
 * Turn-scoped things (phase, clock, projectile, input) are not persisted, so an interrupted
 * turn simply starts over from the stored state.
 */
export class Match {
  readonly terrain: Terrain
  phase: Phase = "waiting"
  projectile: Projectile | null = null
  aim: Aim | null = null

  private ticksLeft = C.TURN_SECONDS * C.TICK_RATE
  private settleTicks = 0
  private quietTicks = 0
  private projectileAge = 0
  private input = { left: false, right: false }
  /** The bear that is in the air from its own jump, as opposed to being blown there. */
  private jumper: number | null = null
  private events: MatchEvent[] = []

  constructor(readonly state: MatchState) {
    this.terrain = Terrain.generate(state.seed, state.craters)
  }

  static create(seed: number, seats: number[], theme: Theme = "summer"): Match {
    const random = createRandom(seed ^ 0x5eed)
    const terrain = Terrain.generate(seed)
    const total = seats.length * C.BEARS_PER_PLAYER
    const spots = findSpawns(terrain, random, total)

    const names = shuffle([...NAMES], random)
    const owners = shuffle(seats.flatMap((seat) => Array<number>(C.BEARS_PER_PLAYER).fill(seat)), random)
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
      seed,
      theme,
      craters: [],
      bears,
      turn: { number: 1, seat: firstSeat, bearId: firstBear.id, wind: windFor(seed, 1) },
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

  snapshot(): Snapshot {
    return {
      phase: this.phase,
      secondsLeft: this.secondsLeft,
      bears: this.state.bears,
      turn: this.state.turn,
      projectile: this.projectile,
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
    const bear = this.activeBear
    if (this.phase !== "aiming" || !bear.alive || !bear.grounded) return
    bear.grounded = false
    bear.vx = bear.facing * C.JUMP_VX
    bear.vy = -C.JUMP_VY
    this.jumper = bear.id
  }

  setAim(aim: Aim): void {
    if (this.phase !== "aiming") return
    this.aim = sanitize(aim)
    this.activeBear.facing = Math.cos(this.aim.angle) >= 0 ? 1 : -1
  }

  fire(aim: Aim): void {
    const bear = this.activeBear
    if (this.phase !== "aiming" || !bear.alive) return
    const { angle, power } = sanitize(aim)
    const speed = C.ROCKET_MIN_SPEED + power * (C.ROCKET_MAX_SPEED - C.ROCKET_MIN_SPEED)
    bear.facing = Math.cos(angle) >= 0 ? 1 : -1
    this.projectile = {
      x: bear.x,
      y: bear.y - C.BEAR_HEIGHT / 2,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
    }
    this.projectileAge = 0
    this.aim = null
    this.phase = "flying"
  }

  /** Removes every bear of a player who gives up. */
  forfeit(seat: number): MatchEvent[] {
    for (const bear of this.state.bears) if (bear.seat === seat) this.kill(bear)
    if (this.state.turn.seat === seat) this.endTurn()
    else this.checkWinner()
    return this.drain()
  }

  step(): MatchEvent[] {
    if (this.phase === "waiting" || this.state.finished) return this.drain()

    if (this.phase === "aiming") {
      this.walk()
      this.ticksLeft--
      if (this.ticksLeft <= 0 || !this.activeBear.alive) this.startSettling()
    }
    if (this.projectile) this.stepProjectile()
    for (const bear of this.state.bears) if (bear.alive) this.stepBear(bear)
    // A bear that fell or drowned on its own turn loses the rest of it.
    if (this.phase === "aiming" && !this.activeBear.alive) this.startSettling()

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
    this.state.turn = { number, seat, bearId: bear.id, wind: windFor(this.state.seed, number) }
  }

  private walk(): void {
    const bear = this.activeBear
    const direction = Number(this.input.right) - Number(this.input.left)
    if (!bear.alive || !bear.grounded || direction === 0) return
    bear.facing = direction > 0 ? 1 : -1
    const x = bear.x + direction * C.WALK_SPEED
    for (let climb = 0; climb <= C.MAX_CLIMB; climb++) {
      if (this.collides(x, bear.y - climb)) continue
      bear.x = x
      bear.y -= climb
      // Follow the ground downhill instead of hopping off every small step.
      for (let drop = 0; drop < C.MAX_CLIMB && !this.collides(bear.x, bear.y + 1); drop++) bear.y++
      return
    }
  }

  private stepBear(bear: Bear): void {
    if (bear.grounded) {
      if (this.collides(bear.x, bear.y + 1)) return
      bear.grounded = false
      bear.vx = 0
      bear.vy = 0
    }

    bear.vy = Math.min(bear.vy + C.GRAVITY, 14)
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bear.vx), Math.abs(bear.vy)) / 2))
    for (let i = 0; i < steps && !bear.grounded; i++) {
      const x = bear.x + bear.vx / steps
      if (!this.collides(x, bear.y)) bear.x = x
      // A jump keeps pushing forward, so it gets over the edge once high enough.
      // Toys sent flying bounce off instead.
      else if (bear.id !== this.jumper) bear.vx *= -0.3

      const y = bear.y + bear.vy / steps
      if (!this.collides(bear.x, y)) bear.y = y
      else if (bear.vy > 0) this.land(bear)
      else bear.vy = 0
    }

    if (bear.y >= C.WATER_LEVEL + 10 || bear.x < -20 || bear.x > C.WORLD_WIDTH + 20) {
      this.kill(bear)
      this.events.push({ type: "splash", x: bear.x, bearId: bear.id })
    }
  }

  private land(bear: Bear): void {
    if (bear.vy > 8.5) this.damage(bear, Math.round((bear.vy - 8.5) * 5))
    // Settle onto the surface, then stop dead.
    for (let i = 0; i < 4 && !this.collides(bear.x, bear.y + 1); i++) bear.y++
    bear.vx = 0
    bear.vy = 0
    bear.grounded = true
    if (bear.id === this.jumper) this.jumper = null
  }

  private collides(x: number, y: number): boolean {
    for (let dy = 0; dy <= C.BEAR_HEIGHT; dy += 4) {
      for (let dx = -C.BEAR_HALF_WIDTH; dx <= C.BEAR_HALF_WIDTH; dx += 4) {
        if (this.terrain.isSolid(x + dx, y - dy)) return true
      }
    }
    return false
  }

  private stepProjectile(): void {
    const rocket = this.projectile!
    rocket.vy += C.GRAVITY
    rocket.vx += this.state.turn.wind * C.WIND_FORCE
    const steps = Math.ceil(Math.max(Math.abs(rocket.vx), Math.abs(rocket.vy)) / 3) || 1
    this.projectileAge++

    for (let i = 0; i < steps; i++) {
      rocket.x += rocket.vx / steps
      rocket.y += rocket.vy / steps
      if (rocket.y >= C.WATER_LEVEL || rocket.x < -200 || rocket.x > C.WORLD_WIDTH + 200) {
        this.events.push({ type: "splash", x: rocket.x })
        this.projectile = null
        this.startSettling()
        return
      }
      const hitBear = this.state.bears.some(
        (bear) =>
          bear.alive &&
          // The shooter cannot be hit by their own rocket on the way out of the barrel.
          (bear.id !== this.state.turn.bearId || this.projectileAge > 10) &&
          Math.abs(bear.x - rocket.x) <= C.BEAR_HALF_WIDTH + 3 &&
          rocket.y >= bear.y - C.BEAR_HEIGHT - 3 &&
          rocket.y <= bear.y + 3,
      )
      if (hitBear || this.terrain.isSolid(rocket.x, rocket.y)) {
        this.explode(rocket.x, rocket.y)
        this.projectile = null
        this.startSettling()
        return
      }
    }
  }

  private explode(rawX: number, rawY: number): void {
    const x = Math.round(rawX)
    const y = Math.round(rawY)
    const r = C.ROCKET_RADIUS
    this.terrain.carve({ x, y, r })
    this.state.craters.push({ x, y, r })

    const hits: { bearId: number; damage: number }[] = []
    for (const bear of this.state.bears) {
      if (!bear.alive) continue
      const dx = bear.x - x
      const dy = bear.y - C.BEAR_HEIGHT / 2 - y
      const distance = Math.sqrt(dx * dx + dy * dy)
      const reach = r + 16
      if (distance >= reach) continue

      const force = 1 - Math.max(0, distance - 12) / (reach - 12)
      const length = distance || 1
      bear.grounded = false
      if (bear.id === this.jumper) this.jumper = null
      bear.vx += (dx / length) * force * 7
      bear.vy += (dy / length) * force * 5 - force * 4
      const damage = Math.max(1, Math.round(C.ROCKET_DAMAGE * force))
      hits.push({ bearId: bear.id, damage })
      this.damage(bear, damage)
    }
    this.events.push({ type: "explosion", explosion: { x, y, r, hits } })
  }

  private damage(bear: Bear, amount: number): void {
    bear.hp = Math.max(0, bear.hp - amount)
    if (bear.hp === 0) this.kill(bear)
  }

  private kill(bear: Bear): void {
    bear.hp = 0
    bear.alive = false
    bear.grounded = true
    bear.vx = 0
    bear.vy = 0
  }
}

function sanitize({ angle, power }: Aim): Aim {
  return {
    angle: Number.isFinite(angle) ? angle : 0,
    power: Number.isFinite(power) ? Math.min(1, Math.max(0, power)) : 0,
  }
}

function windFor(seed: number, turn: number): number {
  const random = createRandom(seed + turn * 7919)
  return Math.round((random() * 2 - 1) * 10) / 10
}

function shuffle<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[items[i], items[j]] = [items[j]!, items[i]!]
  }
  return items
}

/** Picks standing spots spread over the whole map, including islands. */
function findSpawns(terrain: Terrain, random: () => number, count: number): { x: number; y: number }[] {
  const candidates: { x: number; y: number }[] = []
  // Same sample points as Match.collides, so a bear standing here is at rest.
  const free = (x: number, y: number) => {
    for (let dy = 0; dy <= C.BEAR_HEIGHT; dy += 4) {
      for (let dx = -C.BEAR_HALF_WIDTH; dx <= C.BEAR_HALF_WIDTH; dx += 4) {
        if (terrain.isSolid(x + dx, y - dy)) return false
      }
    }
    return true
  }
  for (let x = 90; x < C.WORLD_WIDTH - 90; x += 6) {
    let above = free(x, 60)
    for (let y = 60; y < C.WATER_LEVEL - 40; y++) {
      const below = free(x, y + 1)
      if (above && !below) candidates.push({ x, y })
      above = below
    }
  }
  shuffle(candidates, random)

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

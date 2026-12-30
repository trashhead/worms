import * as C from "./constants"
import { SPECIES } from "./match"
import * as P from "./physics"
import { createRandom } from "./random"
import { Terrain } from "./terrain"
import type { Aim, Bear, LiveSnapshot, LiveState, MatchEvent, Projectile, Theme } from "./types"

const seconds = (value: number) => Math.round(value * C.TICK_RATE)
/** The wind changes this often. */
const WIND_PERIOD = seconds(20)

interface Player {
  left: boolean
  right: boolean
  reload: number
  shield: number
  respawn: number
}

interface Rocket {
  body: Projectile
  shooterId: number
  age: number
}

/**
 * Everyone plays at once with one toy each; the toy's id is the seat.
 * Runs on the server only; call step() at TICK_RATE.
 */
export class LiveMatch {
  readonly terrain: Terrain
  private readonly world: P.World
  private readonly players = new Map<number, Player>()
  private readonly random: () => number
  private rockets: Rocket[] = []
  private events: MatchEvent[] = []
  private countdown = seconds(C.LIVE_COUNTDOWN_SECONDS)

  constructor(readonly state: LiveState) {
    this.terrain = Terrain.generate(state.seed, state.craters)
    this.world = P.createWorld(this.terrain)
    this.random = createRandom(state.seed ^ state.ticks ^ 0x11fe)
    this.world.waterLevel = this.waterLevel()
    for (const bear of state.bears) {
      // Coming back from storage, anyone waiting to respawn starts the wait over.
      this.players.set(bear.id, { left: false, right: false, reload: 0, shield: 0, respawn: seconds(C.LIVE_RESPAWN_SECONDS) })
      bear.aim = null
      bear.shield = false
    }
  }

  static create(seed: number, seats: number[], theme: Theme = "summer"): LiveMatch {
    const random = createRandom(seed ^ 0x5eed)
    const terrain = Terrain.generate(seed)
    const spots = P.shuffle(P.standingSpots(terrain, C.WATER_LEVEL - 40), random)
    const names = P.shuffle([...P.TOY_NAMES], random)

    const taken: { x: number; y: number }[] = []
    const bears: Bear[] = []
    for (const seat of seats) {
      const spot = farthestFrom(spots, taken)!
      taken.push(spot)
      bears[seat] = {
        id: seat,
        seat,
        name: names[seat]!,
        species: SPECIES[seat % SPECIES.length]!,
        x: spot.x,
        y: spot.y,
        vx: 0,
        vy: 0,
        hp: C.MAX_HP,
        alive: true,
        facing: spot.x < C.WORLD_WIDTH / 2 ? 1 : -1,
        grounded: true,
        lives: C.LIVE_LIVES,
        reload: 1,
      }
    }
    // Ids are seats, so fill gaps with toys that are already out.
    for (let id = 0; id < bears.length; id++) {
      bears[id] ??= { ...bears.find(Boolean)!, id, seat: id, lives: 0, hp: 0, alive: false }
    }
    return new LiveMatch({ seed, theme, craters: [], bears, ticks: 0, winnerSeat: null, finished: false })
  }

  snapshot(): LiveSnapshot {
    return {
      mode: "live",
      bears: this.state.bears,
      projectiles: this.rockets.map((rocket) => rocket.body),
      waterLevel: this.world.waterLevel,
      wind: this.wind(),
      countdown: Math.ceil(this.countdown / C.TICK_RATE),
      floodIn: Math.max(0, Math.ceil((seconds(C.LIVE_FLOOD_AFTER_SECONDS) - this.state.ticks) / C.TICK_RATE)),
    }
  }

  setInput(seat: number, left: boolean, right: boolean): void {
    const player = this.players.get(seat)
    if (!player) return
    player.left = left
    player.right = right
  }

  jump(seat: number): void {
    const bear = this.playable(seat)
    if (bear) P.jump(this.world, bear)
  }

  setAim(seat: number, aim: Aim | null): void {
    const bear = this.playable(seat)
    if (!bear) return
    bear.aim = aim && P.sanitizeAim(aim)
    if (bear.aim) bear.facing = Math.cos(bear.aim.angle) >= 0 ? 1 : -1
  }

  fire(seat: number, aim: Aim): void {
    const bear = this.playable(seat)
    const player = this.players.get(seat)
    if (!bear || !player || player.reload > 0) return
    this.rockets.push({ body: P.launch(bear, aim), shooterId: bear.id, age: 0 })
    player.reload = seconds(C.LIVE_RELOAD_SECONDS)
    // Shooting gives up the protection.
    player.shield = 0
    bear.shield = false
    bear.reload = 0
    bear.aim = null
  }

  /** Removes a player who gives up. */
  forfeit(seat: number): MatchEvent[] {
    const bear = this.state.bears[seat]
    if (bear) {
      bear.lives = 0
      P.kill(bear)
    }
    this.checkWinner()
    return this.drain()
  }

  step(): MatchEvent[] {
    if (this.state.finished) return this.drain()
    if (this.countdown > 0) {
      this.countdown--
      return this.drain()
    }
    this.state.ticks++
    this.world.waterLevel = this.waterLevel()
    const living = this.state.bears.filter((bear) => bear.alive)

    for (const bear of living) {
      const player = this.players.get(bear.id)!
      P.walk(this.world, bear, Number(player.right) - Number(player.left))
      if (player.reload > 0) player.reload--
      if (player.shield > 0) player.shield--
      bear.reload = 1 - player.reload / seconds(C.LIVE_RELOAD_SECONDS)
      bear.shield = player.shield > 0
    }
    this.stepRockets()
    for (const bear of this.state.bears) {
      if (bear.alive && P.stepBear(this.world, bear)) this.events.push({ type: "splash", x: bear.x, bearId: bear.id })
    }

    // Whoever died this tick, from whatever cause, loses a life.
    for (const bear of living) {
      if (bear.alive) continue
      bear.lives = Math.max(0, (bear.lives ?? 0) - 1)
      bear.aim = null
      bear.shield = false
      this.world.jumpers.delete(bear.id)
      this.players.get(bear.id)!.respawn = seconds(C.LIVE_RESPAWN_SECONDS)
    }
    this.respawn()
    this.checkWinner()
    return this.drain()
  }

  private stepRockets(): void {
    this.rockets = this.rockets.filter((rocket) => {
      const result = P.stepRocket(this.world, rocket.body, this.wind(), this.state.bears, rocket.shooterId, ++rocket.age)
      if (result === "flying") return true
      if (result === "splash") this.events.push({ type: "splash", x: rocket.body.x })
      else {
        const explosion = P.explode(this.world, rocket.body, this.state.bears)
        this.state.craters.push({ x: explosion.x, y: explosion.y, r: explosion.r })
        this.events.push({ type: "explosion", explosion })
      }
      return false
    })
  }

  private respawn(): void {
    for (const bear of this.state.bears) {
      if (bear.alive || !bear.lives) continue
      const player = this.players.get(bear.id)!
      if (player.respawn > 0) player.respawn--
      bear.respawnIn = Math.ceil(player.respawn / C.TICK_RATE)
      if (player.respawn > 0) continue

      const others = this.state.bears.filter((other) => other.alive)
      const spots = P.shuffle(P.standingSpots(this.terrain, this.world.waterLevel - 30), this.random)
      const spot = farthestFrom(spots, others)
      if (!spot) {
        // The water has taken every place to stand.
        bear.lives = 0
        continue
      }
      Object.assign(bear, { x: spot.x, y: spot.y, vx: 0, vy: 0, hp: C.MAX_HP, alive: true, grounded: true, reload: 1, shield: true, respawnIn: 0 })
      player.reload = 0
      player.shield = seconds(C.LIVE_SHIELD_SECONDS)
    }
  }

  private checkWinner(): void {
    const left = this.state.bears.filter((bear) => (bear.lives ?? 0) > 0)
    if (left.length > 1) return
    this.state.finished = true
    this.state.winnerSeat = left[0]?.seat ?? null
  }

  private playable(seat: number): Bear | null {
    const bear = this.state.bears[seat]
    return bear?.alive && this.countdown === 0 && !this.state.finished ? bear : null
  }

  private wind(): number {
    return P.windFor(this.state.seed, Math.floor(this.state.ticks / WIND_PERIOD))
  }

  private waterLevel(): number {
    const flooding = Math.max(0, this.state.ticks - seconds(C.LIVE_FLOOD_AFTER_SECONDS))
    return C.WATER_LEVEL - (flooding / C.TICK_RATE) * C.LIVE_FLOOD_SPEED
  }

  private drain(): MatchEvent[] {
    const events = this.events
    this.events = []
    return events
  }
}

/** The candidate with the most room to everyone else. */
function farthestFrom(spots: { x: number; y: number }[], others: { x: number; y: number }[]) {
  let best: { x: number; y: number } | undefined
  let room = -1
  // Spots arrive shuffled; a sample keeps the choice varied.
  for (const spot of spots.slice(0, 40)) {
    const nearest = Math.min(Infinity, ...others.map((other) => Math.hypot(other.x - spot.x, other.y - spot.y)))
    if (nearest > room) {
      room = nearest
      best = spot
    }
  }
  return best
}

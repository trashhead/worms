import * as C from "./constants"
import * as P from "./physics"
import type { ClientMessage } from "./protocol"
import type { Terrain } from "./terrain"
import type { Aim, Bear, Crate, Weapon } from "./types"

/** What a bot gets to see of a match. */
export interface BotView {
  terrain: Terrain
  waterLevel: number
  wind: number
  bears: Bear[]
  crates: Crate[]
  /** The toy the bot is playing. */
  bear: Bear
  grenades: number
  /** Turn mode: what is left on the clock. */
  secondsLeft?: number
}

interface Shot extends Aim {
  weapon: Weapon
  score: number
}

type Point = { x: number; y: number }

/** Test shots per tick, so that thinking never holds up the server. */
const SHOTS_PER_TICK = 10
/** Spread of the aim. Bots calculate perfectly, so this is what makes them beatable. */
const ANGLE_ERROR = 0.045
const POWER_ERROR = 0.025
/** Expected damage that makes a shot worth taking without moving first. */
const GOOD_SHOT = 12
/** How many times to look for a better place before shooting anyway. */
const MAX_MOVES = 2
/** Turn mode: stop moving about when this little time is left. */
const HURRY_SECONDS = 15
/** How close to walk up to an opponent. */
const STANDOFF = 160

/**
 * Plays one seat in either game mode. Call step() once per tick; it answers with the same
 * messages a player's client would send, so bots follow the same rules as everyone else.
 */
export class Bot {
  private phase: "pause" | "search" | "aim" | "move" = "pause"
  private ticks = 0
  private moves = 0
  private untried: Omit<Shot, "score">[] = []
  private best: Shot | null = null
  private refined = false
  private origin: Point = { x: 0, y: 0 }
  private walking = 0
  private stuck = 0
  private lastX = 0

  constructor(private readonly random: () => number = Math.random) {
    this.pause()
  }

  step(view: BotView): ClientMessage[] {
    const { bear } = view
    if (!bear.alive) {
      this.moves = 0
      this.walking = 0
      this.pause()
      return []
    }
    // In the air there is nothing to do but wait.
    if (!bear.grounded || bear.hook) return this.walk(0)
    this.ticks--
    if (this.phase === "move") return this.move(view)
    if (this.phase === "pause") {
      if (this.ticks <= 0) this.startSearch(view)
      return this.walk(0)
    }
    // Knocked or washed away while thinking: the calculations no longer hold.
    if (Math.hypot(bear.x - this.origin.x, bear.y - this.origin.y) > 4) this.startSearch(view)
    return this.phase === "search" ? this.search(view) : this.aim(view)
  }

  private pause(): void {
    this.phase = "pause"
    this.ticks = 30 + Math.floor(this.random() * 30)
  }

  private startSearch({ bear, grenades }: BotView): void {
    this.phase = "search"
    this.best = null
    this.refined = false
    this.origin = { x: bear.x, y: bear.y }
    this.untried = []
    const weapons: Weapon[] = grenades > 0 ? ["rocket", "grenade"] : ["rocket"]
    for (const weapon of weapons) {
      for (let angle = -Math.PI - 0.5; angle <= 0.5; angle += 0.11) {
        for (let power = 0.2; power <= 1; power += 0.08) this.untried.push({ weapon, angle, power })
      }
    }
  }

  private search(view: BotView): ClientMessage[] {
    for (const shot of this.untried.splice(-SHOTS_PER_TICK)) {
      const score = this.score(view, shot)
      if (!this.best || score > this.best.score) this.best = { ...shot, score }
    }
    if (this.untried.length > 0) return []

    const best = this.best!
    if (!this.refined) {
      this.refined = true
      for (let i = 0; i < 60; i++) this.untried.push({ weapon: best.weapon, ...this.nudge(best, 0.06, 0.04) })
      return []
    }
    const hurry = view.secondsLeft !== undefined && view.secondsLeft < HURRY_SECONDS
    if (floodNear(view) || (best.score < GOOD_SHOT && this.moves < MAX_MOVES && !hurry)) return this.startMove(view)

    // Miss a little, but not so that it turns into an own goal.
    for (let i = 0; i < 5; i++) {
      const aim = this.nudge(best, ANGLE_ERROR, POWER_ERROR)
      const score = this.score(view, { ...best, ...aim })
      if (score < -1 && score < best.score) continue
      this.best = { ...best, ...aim, score }
      break
    }
    this.phase = "aim"
    this.ticks = 40
    return []
  }

  /** Pulls back like a player would, then lets go. */
  private aim({ bear }: BotView): ClientMessage[] {
    const { angle, power, weapon } = this.best!
    if (this.ticks > 0) return [{ type: "aim", angle, power: power * Math.min(1, 1.3 - this.ticks / 40) }]
    if (bear.reload !== undefined && bear.reload < 1) return [{ type: "aim", angle, power }]
    // Only live mode goes on after the shot. Keep moving, so as not to be an easy target.
    this.moves = 0
    this.phase = "move"
    this.ticks = 60 + Math.floor(this.random() * 60)
    return [{ type: "fire", angle, power, weapon }]
  }

  private startMove(view: BotView): ClientMessage[] {
    this.phase = "move"
    this.moves++
    this.stuck = 0
    this.ticks = 120 + Math.floor(this.random() * 80)
    if (floodNear(view) || this.random() < 0.4) return this.swing(view) ?? []
    return []
  }

  private move(view: BotView): ClientMessage[] {
    const { bear } = view
    const goal = this.goal(view)
    if (this.ticks <= 0 || !goal || Math.abs(goal.x - bear.x) <= goal.near) return this.stopMoving(view)

    const direction = goal.x > bear.x ? 1 : -1
    this.stuck = this.walking && Math.abs(bear.x - this.lastX) < 0.1 ? this.stuck + 1 : 0
    this.lastX = bear.x
    const canWalk = this.stuck < 6 && !!land(view, (world, toy) => P.walk(world, toy, direction))
    if (canWalk) return this.walk(direction)

    this.stuck = 0
    const across = bear.facing === direction ? land(view, P.jump) : null
    if (across && (across.x - bear.x) * direction > 15) return [...this.walk(0), { type: "jump" }]
    const swing = this.swing(view)
    return swing ? [...this.walk(0), ...swing] : this.stopMoving(view)
  }

  private stopMoving(view: BotView): ClientMessage[] {
    this.startSearch(view)
    return this.walk(0)
  }

  /** Somewhere worth going: a crate close by, or else the nearest opponent. */
  private goal({ bear, bears, crates }: BotView): (Point & { near: number }) | null {
    const distance = (point: Point) => Math.hypot(point.x - bear.x, point.y - bear.y)
    const closest = <T extends Point>(points: T[]) => points.sort((a, b) => distance(a) - distance(b))[0]
    const crate = closest(crates.filter((candidate) => candidate.landed && distance(candidate) < 260))
    if (crate) return { x: crate.x, y: crate.y, near: 4 }
    const enemy = closest(bears.filter((other) => other.alive && other.seat !== bear.seat))
    return enemy ? { x: enemy.x, y: enemy.y, near: STANDOFF } : null
  }

  /** Throws the hook where it leads closer to the goal, or away from rising water. */
  private swing(view: BotView): ClientMessage[] | null {
    const { bear } = view
    const goal = this.goal(view)
    const flood = floodNear(view)
    if (!goal && !flood) return null
    let best: Aim | null = null
    let bestGain = 40
    for (let angle = -Math.PI + 0.1; angle < -0.05; angle += 0.12) {
      const spot = land(view, (_world, toy) => P.throwHook(toy, { angle, power: 1 }))
      if (!spot) continue
      const gain = flood || !goal ? bear.y - spot.y : Math.abs(goal.x - bear.x) - Math.abs(goal.x - spot.x)
      if (gain <= bestGain) continue
      bestGain = gain
      best = { angle, power: 1 }
    }
    return best && [{ type: "fire", weapon: "hook", ...best }]
  }

  private walk(direction: number): ClientMessage[] {
    if (direction === this.walking) return []
    this.walking = direction
    return [{ type: "input", left: direction < 0, right: direction > 0 }]
  }

  private nudge({ angle, power }: Aim, angleError: number, powerError: number): Aim {
    // Two dice rather than one, so small errors are the most common.
    const error = () => this.random() + this.random() - 1
    return P.sanitizeAim({ angle: angle + error() * angleError * 2, power: power + error() * powerError * 2 })
  }

  /** Expected damage to opponents, minus harm to the bot's own toys. Misses come out just below zero. */
  private score(view: BotView, shot: Omit<Shot, "score">): number {
    const { bear, bears, crates, wind } = view
    const world = still(view)
    const body = P.launch({ ...bear }, shot, shot.weapon)
    let result: P.RocketResult = "flying"
    for (let age = 1; result === "flying" && age < C.TICK_RATE * 10; age++) {
      result =
        shot.weapon === "grenade"
          ? P.stepGrenade(world, body, () => {})
          : P.stepRocket(world, body, wind, bears, bear.id, age, crates)
    }
    if (result !== "hit") return -2

    let score = 0
    let nearest = Infinity
    for (const other of bears) {
      if (!other.alive || other.shield) continue
      const { damage, distance } = P.blast(body, other)
      const own = other.seat === bear.seat
      if (!own) nearest = Math.min(nearest, distance)
      if (damage === 0) continue
      const value = Math.min(damage, other.hp) + (damage >= other.hp ? 30 : 0)
      score += own ? -1.5 * value : value
    }
    return score || -Math.min(1, nearest / C.WORLD_WIDTH)
  }
}

/** A world to try things out in. Trying never changes the ground. */
function still({ terrain, waterLevel }: BotView): P.World {
  return { terrain, waterLevel, jumpers: new Set() }
}

/** Where the toy ends up after doing something, or null if it would get hurt. */
function land(view: BotView, action: (world: P.World, toy: Bear) => void): Bear | null {
  const world = still(view)
  const toy = { ...view.bear }
  action(world, toy)
  for (let i = 0; i < C.TICK_RATE * 6; i++) {
    P.stepBear(world, toy)
    if (!toy.alive || toy.hp < view.bear.hp) return null
    if (toy.grounded && !toy.hook) return toy.y < view.waterLevel - 5 ? toy : null
  }
  return null
}

function floodNear({ bear, waterLevel }: BotView): boolean {
  return waterLevel < C.WATER_LEVEL && waterLevel - bear.y < 90
}

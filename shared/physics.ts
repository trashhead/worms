import * as C from "./constants"
import { createRandom } from "./random"
import type { Terrain } from "./terrain"
import type { Aim, Bear, Explosion, Projectile } from "./types"

/** What bodies and rockets move through. Shared by both game modes. */
export interface World {
  terrain: Terrain
  waterLevel: number
  /** Bears in the air from their own jump, as opposed to being blown there. */
  jumpers: Set<number>
}

export function createWorld(terrain: Terrain): World {
  return { terrain, waterLevel: C.WATER_LEVEL, jumpers: new Set() }
}

export function collides(terrain: Terrain, x: number, y: number): boolean {
  for (let dy = 0; dy <= C.BEAR_HEIGHT; dy += 4) {
    for (let dx = -C.BEAR_HALF_WIDTH; dx <= C.BEAR_HALF_WIDTH; dx += 4) {
      if (terrain.isSolid(x + dx, y - dy)) return true
    }
  }
  return false
}

export function walk({ terrain }: World, bear: Bear, direction: number): void {
  if (!bear.alive || !bear.grounded || direction === 0) return
  bear.facing = direction > 0 ? 1 : -1
  const x = bear.x + direction * C.WALK_SPEED
  for (let climb = 0; climb <= C.MAX_CLIMB; climb++) {
    if (collides(terrain, x, bear.y - climb)) continue
    bear.x = x
    bear.y -= climb
    // Follow the ground downhill instead of hopping off every small step.
    for (let drop = 0; drop < C.MAX_CLIMB && !collides(terrain, bear.x, bear.y + 1); drop++) bear.y++
    return
  }
}

export function jump(world: World, bear: Bear): void {
  if (!bear.alive || !bear.grounded) return
  bear.grounded = false
  bear.vx = bear.facing * C.JUMP_VX
  bear.vy = -C.JUMP_VY
  world.jumpers.add(bear.id)
}

export function kill(bear: Bear): void {
  bear.hp = 0
  bear.alive = false
  bear.grounded = true
  bear.vx = 0
  bear.vy = 0
}

function hurt(bear: Bear, amount: number): void {
  bear.hp = Math.max(0, bear.hp - amount)
  if (bear.hp === 0) kill(bear)
}

/** Gravity, walls, landing and drowning for one tick. Returns true if the bear drowned. */
export function stepBear(world: World, bear: Bear): boolean {
  const { terrain } = world
  if (bear.grounded) {
    // The rising water reaches toys that stand still, too.
    if (bear.y >= world.waterLevel + 10) {
      kill(bear)
      return true
    }
    if (collides(terrain, bear.x, bear.y + 1)) return false
    bear.grounded = false
    bear.vx = 0
    bear.vy = 0
  }

  bear.vy = Math.min(bear.vy + C.GRAVITY, 14)
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bear.vx), Math.abs(bear.vy)) / 2))
  for (let i = 0; i < steps && !bear.grounded; i++) {
    const x = bear.x + bear.vx / steps
    if (!collides(terrain, x, bear.y)) bear.x = x
    // A jump keeps pushing forward, so it gets over the edge once high enough.
    // Toys sent flying bounce off instead.
    else if (!world.jumpers.has(bear.id)) bear.vx *= -0.3

    const y = bear.y + bear.vy / steps
    if (!collides(terrain, bear.x, y)) bear.y = y
    else if (bear.vy > 0) land(world, bear)
    else bear.vy = 0
  }

  if (bear.y >= world.waterLevel + 10 || bear.x < -20 || bear.x > C.WORLD_WIDTH + 20) {
    world.jumpers.delete(bear.id)
    kill(bear)
    return true
  }
  return false
}

function land(world: World, bear: Bear): void {
  if (bear.vy > 8.5) hurt(bear, Math.round((bear.vy - 8.5) * 5))
  // Settle onto the surface, then stop dead.
  for (let i = 0; i < 4 && !collides(world.terrain, bear.x, bear.y + 1); i++) bear.y++
  bear.vx = 0
  bear.vy = 0
  bear.grounded = true
  world.jumpers.delete(bear.id)
}

export function sanitizeAim({ angle, power }: Aim): Aim {
  return {
    angle: Number.isFinite(angle) ? angle : 0,
    power: Number.isFinite(power) ? Math.min(1, Math.max(0, power)) : 0,
  }
}

export function launch(bear: Bear, aim: Aim): Projectile {
  const { angle, power } = sanitizeAim(aim)
  const speed = C.ROCKET_MIN_SPEED + power * (C.ROCKET_MAX_SPEED - C.ROCKET_MIN_SPEED)
  bear.facing = Math.cos(angle) >= 0 ? 1 : -1
  return { x: bear.x, y: bear.y - C.BEAR_HEIGHT / 2, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed }
}

export type RocketResult = "flying" | "splash" | "hit"

/** Moves a rocket one tick. On "hit" it sits where it should explode. */
export function stepRocket(world: World, rocket: Projectile, wind: number, bears: Bear[], shooterId: number, age: number): RocketResult {
  rocket.vy += C.GRAVITY
  rocket.vx += wind * C.WIND_FORCE
  const steps = Math.ceil(Math.max(Math.abs(rocket.vx), Math.abs(rocket.vy)) / 3) || 1

  for (let i = 0; i < steps; i++) {
    rocket.x += rocket.vx / steps
    rocket.y += rocket.vy / steps
    if (rocket.y >= world.waterLevel || rocket.x < -200 || rocket.x > C.WORLD_WIDTH + 200) return "splash"
    const hitBear = bears.some(
      (bear) =>
        bear.alive &&
        // The shooter cannot be hit by their own rocket on the way out of the barrel.
        (bear.id !== shooterId || age > 10) &&
        Math.abs(bear.x - rocket.x) <= C.BEAR_HALF_WIDTH + 3 &&
        rocket.y >= bear.y - C.BEAR_HEIGHT - 3 &&
        rocket.y <= bear.y + 3,
    )
    if (hitBear || world.terrain.isSolid(rocket.x, rocket.y)) return "hit"
  }
  return "flying"
}

/** Carves a crater and throws toys around. The caller stores the crater. */
export function explode(world: World, at: { x: number; y: number }, bears: Bear[]): Explosion {
  const x = Math.round(at.x)
  const y = Math.round(at.y)
  const r = C.ROCKET_RADIUS
  world.terrain.carve({ x, y, r })

  const hits: Explosion["hits"] = []
  for (const bear of bears) {
    if (!bear.alive || bear.shield) continue
    const dx = bear.x - x
    const dy = bear.y - C.BEAR_HEIGHT / 2 - y
    const distance = Math.sqrt(dx * dx + dy * dy)
    const reach = r + 16
    if (distance >= reach) continue

    const force = 1 - Math.max(0, distance - 12) / (reach - 12)
    const length = distance || 1
    bear.grounded = false
    world.jumpers.delete(bear.id)
    bear.vx += (dx / length) * force * 7
    bear.vy += (dy / length) * force * 5 - force * 4
    const damage = Math.max(1, Math.round(C.ROCKET_DAMAGE * force))
    hits.push({ bearId: bear.id, damage })
    hurt(bear, damage)
  }
  return { x, y, r, hits }
}

export function windFor(seed: number, step: number): number {
  const random = createRandom(seed + step * 7919)
  return Math.round((random() * 2 - 1) * 10) / 10
}

/** Every place a toy could stand, above the given height. */
export function standingSpots(terrain: Terrain, below: number): { x: number; y: number }[] {
  const spots: { x: number; y: number }[] = []
  for (let x = 90; x < C.WORLD_WIDTH - 90; x += 6) {
    let above = !collides(terrain, x, 60)
    for (let y = 60; y < below; y++) {
      const next = !collides(terrain, x, y + 1)
      if (above && !next) spots.push({ x, y })
      above = next
    }
  }
  return spots
}

export function shuffle<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[items[i], items[j]] = [items[j]!, items[i]!]
  }
  return items
}

export const TOY_NAMES = [
  "Nalle", "Tussan", "Luddis", "Bamsing", "Fluffe", "Sudden", "Pösen", "Knopp",
  "Mysan", "Stoppe", "Flinta", "Puff", "Gosan", "Tofsen", "Muffin", "Snutte",
]

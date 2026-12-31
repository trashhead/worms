import * as C from "./constants"
import { createRandom } from "./random"
import type { Terrain } from "./terrain"
import type { Aim, Bear, Crate, Explosion, Hook, Projectile, Weapon } from "./types"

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
  bear.hook = null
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
  if (bear.hook) {
    stepHook(world, bear, bear.hook)
    // Hanging on the rope replaces gravity.
    if (bear.hook?.attached) return false
  }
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

export function throwHook(bear: Bear, aim: Aim): void {
  const { angle } = sanitizeAim(aim)
  bear.facing = Math.cos(angle) >= 0 ? 1 : -1
  bear.hook = { x: bear.x, y: bear.y - C.BEAR_HEIGHT / 2, vx: Math.cos(angle) * C.HOOK_SPEED, vy: Math.sin(angle) * C.HOOK_SPEED, attached: false, age: 0 }
}

/** Flies the hook until it takes hold, then reels the toy in. */
function stepHook(world: World, bear: Bear, hook: Hook): void {
  const { terrain } = world
  hook.age++
  if (!hook.attached) {
    for (let i = 0; i < 7; i++) {
      hook.x += hook.vx / 7
      hook.y += hook.vy / 7
      if (hook.y >= world.waterLevel) break
      if (!terrain.isSolid(hook.x, hook.y)) continue
      hook.attached = true
      hook.age = 0
      bear.grounded = false
      bear.vx = bear.vy = 0
      world.jumpers.delete(bear.id)
      return
    }
    if (hook.y >= world.waterLevel || hook.age * C.HOOK_SPEED >= C.HOOK_RANGE) bear.hook = null
    return
  }

  // The ground it holds on to may be blown away, or the toy may hang up on something.
  if (!holds(terrain, hook) || hook.age > C.TICK_RATE * 3) {
    bear.hook = null
    return
  }
  const dx = hook.x - bear.x
  const dy = hook.y - (bear.y - C.BEAR_HEIGHT / 2)
  const distance = Math.hypot(dx, dy)
  const pull = Math.min(C.HOOK_REEL_SPEED, distance)
  let moved = false
  // In small steps, sliding along whatever is in the way.
  for (let i = 0; i < 3 && distance > 1; i++) {
    const x = bear.x + (dx / distance) * (pull / 3)
    if (!collides(terrain, x, bear.y) && Math.abs(x - bear.x) > 0.05) {
      bear.x = x
      moved = true
    }
    const y = bear.y + (dy / distance) * (pull / 3)
    if (!collides(terrain, bear.x, y) && Math.abs(y - bear.y) > 0.05) {
      bear.y = y
      moved = true
    }
  }
  if (moved && distance - pull > 4 && bear.y < world.waterLevel) return
  bear.hook = null
  if (Math.hypot(hook.x - bear.x, hook.y - bear.y + C.BEAR_HEIGHT / 2) < 40) hoist(world, bear, hook)
}

function holds(terrain: Terrain, { x, y }: Hook): boolean {
  for (let dy = -3; dy <= 3; dy += 3) for (let dx = -3; dx <= 3; dx += 3) if (terrain.isSolid(x + dx, y + dy)) return true
  return false
}

/** Climbs up to the first place to stand above the hook, if there is one close enough. */
function hoist(world: World, bear: Bear, hook: Hook): void {
  for (let up = 0; up <= C.HOOK_HOIST; up++) {
    for (const aside of [0, -6, 6, -12, 12]) {
      const x = hook.x + aside
      const y = Math.round(hook.y) - up
      if (y >= world.waterLevel || collides(world.terrain, x, y) || !collides(world.terrain, x, y + 1)) continue
      Object.assign(bear, { x, y, vx: 0, vy: 0, grounded: true })
      return
    }
  }
}

export function sanitizeAim({ angle, power }: Aim): Aim {
  return {
    angle: Number.isFinite(angle) ? angle : 0,
    power: Number.isFinite(power) ? Math.min(1, Math.max(0, power)) : 0,
  }
}

export function launch(bear: Bear, aim: Aim, weapon: Weapon = "rocket"): Projectile {
  const { angle, power } = sanitizeAim(aim)
  const speed = C.ROCKET_MIN_SPEED + power * (C.ROCKET_MAX_SPEED - C.ROCKET_MIN_SPEED)
  bear.facing = Math.cos(angle) >= 0 ? 1 : -1
  const body = { x: bear.x, y: bear.y - C.BEAR_HEIGHT / 2, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed }
  return weapon === "grenade" ? { ...body, weapon, fuse: Math.round(C.GRENADE_FUSE_SECONDS * C.TICK_RATE) } : body
}

export type RocketResult = "flying" | "splash" | "hit"

/** Moves a grenade one tick. "hit" means the fuse ran out. Wind does not touch it. */
export function stepGrenade(world: World, grenade: Projectile, onBounce: () => void): RocketResult {
  grenade.vy += C.GRAVITY
  const steps = Math.ceil(Math.max(Math.abs(grenade.vx), Math.abs(grenade.vy)) / 3) || 1
  let bounced = 0
  for (let i = 0; i < steps; i++) {
    const x = grenade.x + grenade.vx / steps
    if (world.terrain.isSolid(x, grenade.y)) {
      bounced = Math.max(bounced, Math.abs(grenade.vx))
      grenade.vx *= -C.GRENADE_BOUNCE
    } else grenade.x = x
    const y = grenade.y + grenade.vy / steps
    if (world.terrain.isSolid(grenade.x, y)) {
      bounced = Math.max(bounced, Math.abs(grenade.vy))
      grenade.vy *= -C.GRENADE_BOUNCE
      grenade.vx *= 0.8
    } else grenade.y = y
  }
  if (bounced > 1.5) onBounce()
  if (grenade.y >= world.waterLevel || grenade.x < -200 || grenade.x > C.WORLD_WIDTH + 200) return "splash"
  return --grenade.fuse! <= 0 ? "hit" : "flying"
}

/** Rockets go off against crates as well. */
export function hitsCrate(rocket: Projectile, crates: Crate[]): boolean {
  return crates.some(
    (crate) => Math.abs(crate.x - rocket.x) <= C.CRATE_SIZE / 2 + 3 && rocket.y >= crate.y - C.CRATE_SIZE - 3 && rocket.y <= crate.y + 3,
  )
}

/** Blows nearby crates away from an explosion. They are never destroyed by it. */
export function knockCrates(crates: Crate[], at: Explosion): void {
  const reach = at.r + C.CRATE_SIZE
  for (const crate of crates) {
    const dx = crate.x - at.x
    const dy = crate.y - C.CRATE_SIZE / 2 - at.y
    const distance = Math.sqrt(dx * dx + dy * dy)
    if (distance >= reach) continue
    const force = 1 - distance / reach / 2
    const length = distance || 1
    crate.vx = (dx / length) * force * 7
    crate.vy = (dy / length) * force * 4 - force * 4
    crate.landed = false
  }
}

/** Moves a rocket one tick. On "hit" it sits where it should explode. */
export function stepRocket(world: World, rocket: Projectile, wind: number, bears: Bear[], shooterId: number, age: number, crates: Crate[] = []): RocketResult {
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
    if (hitBear || world.terrain.isSolid(rocket.x, rocket.y) || hitsCrate(rocket, crates)) return "hit"
  }
  return "flying"
}

/** How hard an explosion hits a toy. Force and damage are 0 out of reach. */
export function blast(at: { x: number; y: number; weapon?: Weapon }, bear: Bear): { dx: number; dy: number; distance: number; force: number; damage: number } {
  const grenade = at.weapon === "grenade"
  const dx = bear.x - at.x
  const dy = bear.y - C.BEAR_HEIGHT / 2 - at.y
  const distance = Math.sqrt(dx * dx + dy * dy)
  const reach = (grenade ? C.GRENADE_RADIUS : C.ROCKET_RADIUS) + 16
  if (distance >= reach) return { dx, dy, distance, force: 0, damage: 0 }
  const force = 1 - Math.max(0, distance - 12) / (reach - 12)
  return { dx, dy, distance, force, damage: Math.max(1, Math.round((grenade ? C.GRENADE_DAMAGE : C.ROCKET_DAMAGE) * force)) }
}

/** Carves a crater and throws toys around. The caller stores the crater. */
export function explode(world: World, at: { x: number; y: number; weapon?: Weapon }, bears: Bear[]): Explosion {
  const x = Math.round(at.x)
  const y = Math.round(at.y)
  const r = at.weapon === "grenade" ? C.GRENADE_RADIUS : C.ROCKET_RADIUS
  world.terrain.carve({ x, y, r })

  const hits: Explosion["hits"] = []
  for (const bear of bears) {
    if (!bear.alive || bear.shield) continue
    const { dx, dy, distance, force, damage } = blast({ x, y, weapon: at.weapon }, bear)
    if (damage === 0) continue
    const length = distance || 1
    bear.grounded = false
    bear.hook = null
    world.jumpers.delete(bear.id)
    bear.vx += (dx / length) * force * 7
    bear.vy += (dy / length) * force * 5 - force * 4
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

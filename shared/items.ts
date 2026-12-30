import * as C from "./constants"
import type { World } from "./physics"
import { createRandom } from "./random"
import type { Bear, Crate, CrateKind, MatchEvent } from "./types"

/** Grenades per seat. */
export type Ammo = Record<number, number>

/** A new crate high above somewhere along the map. The same seed and number give the same crate. */
export function newCrate(seed: number, id: number): Crate {
  const random = createRandom(seed + id * 104729)
  const kind: CrateKind = random() < 0.55 ? "grenade" : "patch"
  const x = Math.round(160 + random() * (C.WORLD_WIDTH - 320))
  return { id, kind, x, y: 30, landed: false, behind: random() < C.CRATE_BEHIND_CHANCE }
}

const HALF = C.CRATE_SIZE / 2

/** Whether this pixel stops the crate. */
function stops(world: World, crate: Crate, x: number, y: number): boolean {
  return crate.behind ? world.terrain.isGround(x, y) : world.terrain.isSolid(x, y)
}

/** Whether the crate rests on something. */
function supported(world: World, crate: Crate): boolean {
  for (let dx = -HALF; dx <= HALF; dx += 4) if (stops(world, crate, crate.x + dx, crate.y + 1)) return true
  return false
}

/** Whether terrain overlaps the crate if its bottom edge were centred on (x, y). */
function blocked(world: World, crate: Crate, x: number, y: number): boolean {
  for (let dy = 0; dy < C.CRATE_SIZE; dy += 4)
    for (let dx = -HALF; dx <= HALF; dx += 4) if (stops(world, crate, x + dx, y - dy)) return true
  return false
}

/** One tick for a crate that is falling or has been blown into the air. */
function moveCrate(world: World, crate: Crate): void {
  // Gravity pulls until the parachute holds it back.
  const vy = Math.min((crate.vy ?? 0) + C.GRAVITY, C.CRATE_FALL_SPEED)
  let vx = (crate.vx ?? 0) * C.CRATE_DRAG
  if (Math.abs(vx) < 0.05) vx = 0

  const steps = Math.ceil(Math.max(Math.abs(vx), Math.abs(vy)) / 2) || 1
  crate.vx = vx
  crate.vy = vy
  for (let i = 0; i < steps; i++) {
    if (crate.vx) {
      if (blocked(world, crate, crate.x + vx / steps, crate.y)) crate.vx = 0
      else crate.x += vx / steps
    }
    if (vy < 0) {
      if (blocked(world, crate, crate.x, crate.y + vy / steps)) crate.vy = 0
      else crate.y += vy / steps
    } else if (supported(world, crate)) {
      crate.vx = 0
      crate.vy = 0
      return
    } else crate.y += vy / steps
  }
}

/** Parachutes crates down and drops the ones the sea takes. Returns those left. */
export function stepCrates(world: World, crates: Crate[], events: MatchEvent[]): Crate[] {
  return crates.filter((crate) => {
    const rising = (crate.vy ?? 0) < 0
    crate.landed = !rising && supported(world, crate)
    if (!crate.landed) moveCrate(world, crate)
    else crate.vx = crate.vy = 0
    if (crate.y < world.waterLevel) return true
    events.push({ type: "splash", x: crate.x })
    return false
  })
}

/** Hands out the contents of crates a toy touches. Returns those left. */
export function collectCrates(crates: Crate[], bears: Bear[], ammo: Ammo, events: MatchEvent[]): Crate[] {
  return crates.filter((crate) => {
    const taker = bears.find(
      (bear) =>
        bear.alive &&
        Math.abs(bear.x - crate.x) <= C.BEAR_HALF_WIDTH + HALF &&
        bear.y >= crate.y - C.CRATE_SIZE &&
        bear.y - C.BEAR_HEIGHT <= crate.y,
    )
    if (!taker) return true
    if (crate.kind === "grenade") ammo[taker.seat] = (ammo[taker.seat] ?? 0) + C.GRENADES_PER_CRATE
    else taker.hp = Math.min(C.MAX_HP, taker.hp + C.PATCH_HP)
    events.push({ type: "pickup", bearId: taker.id, kind: crate.kind })
    return false
  })
}

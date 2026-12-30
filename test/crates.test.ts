import { describe, expect, test } from "bun:test"
import { GRENADES_PER_CRATE, LIVE_COUNTDOWN_SECONDS, LIVE_CRATE_SECONDS, MAX_HP, TICK_RATE } from "../shared/constants"
import { LiveMatch } from "../shared/live"
import { Match } from "../shared/match"
import { stepCrates } from "../shared/items"
import { createWorld, knockCrates } from "../shared/physics"
import { Terrain } from "../shared/terrain"
import type { Crate, MatchEvent } from "../shared/types"

/** A turn match with a crate right on the active toy. */
function withCrate(kind: Crate["kind"]) {
  const match = Match.create(4, [0, 1])
  const bear = match.activeBear
  match.state.crates = [{ id: 1, kind, x: bear.x, y: bear.y, landed: true }]
  match.begin()
  return { match, bear }
}

describe("crates", () => {
  test("a patch kit sews hit points back, but not past full", () => {
    const { match, bear } = withCrate("patch")
    bear.hp = 80
    match.step()
    expect(bear.hp).toBe(MAX_HP)
    expect(match.state.crates).toHaveLength(0)
  })

  test("grenades come from crates and run out", () => {
    const { match, bear } = withCrate("grenade")
    match.step()
    expect(match.state.ammo![bear.seat]).toBe(GRENADES_PER_CRATE)
    match.fire({ angle: -Math.PI / 2, power: 0.3 }, "grenade")
    expect(match.projectile?.weapon).toBe("grenade")
    expect(match.state.ammo![bear.seat]).toBe(GRENADES_PER_CRATE - 1)
  })

  test("no grenade without stock", () => {
    const match = Match.create(4, [0, 1])
    match.begin()
    match.fire({ angle: 0, power: 1 }, "grenade")
    expect(match.projectile).toBeNull()
  })

  test("a grenade bounces and goes off on its fuse", () => {
    const { match } = withCrate("grenade")
    match.step()
    match.fire({ angle: -1.2, power: 0.25 }, "grenade")
    const events: MatchEvent[] = []
    let ticks = 0
    while (!events.some((event) => event.type === "explosion" || event.type === "splash") && ticks < 1000) {
      events.push(...match.step())
      ticks++
    }
    expect(ticks).toBe(3 * TICK_RATE)
    expect(events.some((event) => event.type === "bounce")).toBe(true)
  })

  test("a blast throws a crate instead of destroying it, and it comes down again", () => {
    const { match, bear } = withCrate("patch")
    const x = bear.x + 60
    match.state.crates = [{ id: 1, kind: "patch", x, y: 100, landed: false }]
    const world = createWorld(Terrain.generate(match.state.seed, [], match.state.map))
    knockCrates(match.state.crates, { x: x - 10, y: 95, r: 40, hits: [] })
    let crates = match.state.crates
    crates = stepCrates(world, crates, [])
    expect(crates[0]!.x).toBeGreaterThan(x)
    expect(crates[0]!.y).toBeLessThan(100)
    for (let i = 0; i < 2000 && crates.length && !crates[0]!.landed; i++) crates = stepCrates(world, crates, [])
    // Either it rests on the ground or the sea took it.
    expect(crates.every((crate) => crate.landed)).toBe(true)
  })

  test("the hook reels a toy up onto a platform, without ending the turn", () => {
    const { match, bear } = withCrate("patch")
    match.state.crates = []
    // Flat ground with a platform floating above it.
    match.terrain.mask.fill(0)
    for (let x = 0; x < match.terrain.width; x++)
      for (let y = 600; y < 640; y++) match.terrain.mask[y * match.terrain.width + x] = 1
    for (let x = 700; x < 900; x++)
      for (let y = 360; y < 400; y++) match.terrain.mask[y * match.terrain.width + x] = 1
    Object.assign(bear, { x: 800, y: 599 })
    match.fire({ angle: -Math.PI / 2, power: 1 }, "hook")
    for (let i = 0; i < 120; i++) match.step()
    expect(bear.y).toBe(359)
    expect(bear.grounded).toBe(true)
    expect(bear.hook).toBeNull()
    expect(match.phase).toBe("aiming")
    // There is no limit: the next throw goes off as well.
    match.fire({ angle: -Math.PI / 2, power: 1 }, "hook")
    expect(bear.hook).not.toBeNull()
  })

  test("a hook that finds nothing comes back empty", () => {
    const { match, bear } = withCrate("patch")
    match.terrain.mask.fill(0, 0, match.terrain.width * 300)
    Object.assign(bear, { y: 100 })
    match.fire({ angle: -Math.PI / 2, power: 1 }, "hook")
    for (let i = 0; i < 60; i++) match.step()
    expect(bear.hook).toBeNull()
  })

  test("most crates fall past an island, the rest land on it", () => {
    const terrain = new Terrain()
    // Ground at 600 and an island (mask value 2) at 360.
    terrain.mask.fill(1, terrain.width * 600, terrain.width * 640)
    terrain.mask.fill(2, terrain.width * 360, terrain.width * 400)
    const world = createWorld(terrain)
    let crates: Crate[] = [true, false].map((behind, id) => ({ id, kind: "patch", x: 800, y: 100, landed: false, behind }))
    for (let i = 0; i < 1000; i++) crates = stepCrates(world, crates, [])
    expect(crates.map((crate) => Math.round(crate.y / 10) * 10)).toEqual([600, 360])
  })

  test("live matches drop crates that parachute down", () => {
    const match = LiveMatch.create(8, [0, 1])
    for (let i = 0; i < (LIVE_COUNTDOWN_SECONDS + LIVE_CRATE_SECONDS) * TICK_RATE; i++) match.step()
    expect(match.state.dropped).toBe(1)
  })
})

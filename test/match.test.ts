import { describe, expect, test } from "bun:test"
import { BEARS_PER_PLAYER, TICK_RATE, TURN_SECONDS } from "../shared/constants"
import { Match } from "../shared/match"
import { Terrain } from "../shared/terrain"
import type { MatchEvent } from "../shared/types"

function runTurn(match: Match): MatchEvent[] {
  const events: MatchEvent[] = []
  for (let i = 0; i < TICK_RATE * (TURN_SECONDS + 20); i++) {
    events.push(...match.step())
    if (events.some((event) => event.type === "turn-over")) return events
  }
  throw new Error("turn never ended")
}

describe("terrain", () => {
  test("is the same for the same seed and craters", () => {
    const craters = [{ x: 500, y: 600, r: 50 }]
    expect(Terrain.generate(42, craters).mask).toEqual(Terrain.generate(42, craters).mask)
    expect(Terrain.generate(43).mask).not.toEqual(Terrain.generate(42).mask)
    // Matches stored before the islands were spread out must keep their ground.
    const first = new Bun.CryptoHasher("sha256").update(Terrain.generate(42, [], 1).mask.map((value) => (value ? 1 : 0))).digest("hex")
    expect(first.startsWith("5ab989992e75f083")).toBe(true)
  })
})

describe("match", () => {
  test("places every bear on solid ground, for many seeds and four players", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const match = Match.create(seed, [0, 1, 2, 3])
      expect(match.state.bears).toHaveLength(4 * BEARS_PER_PLAYER)
      match.begin()
      for (let i = 0; i < 30; i++) match.step()
      for (const bear of match.state.bears) expect([bear.hp, bear.grounded]).toEqual([100, true])
    }
  })

  test("waits until the player starts the turn", () => {
    const match = Match.create(1, [0, 1])
    for (let i = 0; i < TICK_RATE * 100; i++) expect(match.step()).toEqual([])
    expect(match.secondsLeft).toBe(TURN_SECONDS)
  })

  test("passes the turn to the next player when time runs out", () => {
    const match = Match.create(7, [0, 1])
    const first = match.state.turn.seat
    match.begin()
    runTurn(match)
    expect(match.state.turn.seat).not.toBe(first)
    expect(match.phase).toBe("waiting")
  })

  test("a rocket fired into the ground leaves a crater and hurts the shooter", () => {
    const match = Match.create(3, [0, 1])
    const shooter = match.activeBear
    match.begin()
    match.fire({ angle: Math.PI / 2, power: 0.2 })
    const events = runTurn(match)
    expect(events.some((event) => event.type === "explosion")).toBe(true)
    expect(match.state.craters).toHaveLength(1)
    expect(shooter.hp).toBeLessThan(100)
    // The stored state rebuilds the same ground.
    expect(new Match(structuredClone(match.state)).terrain.mask).toEqual(match.terrain.mask)
  })

  test("walking moves the active bear", () => {
    const match = Match.create(11, [0, 1])
    const bear = match.activeBear
    const start = bear.x
    match.begin()
    match.setInput(bear.facing < 0, bear.facing > 0)
    for (let i = 0; i < 20; i++) match.step()
    expect(Math.abs(bear.x - start)).toBeGreaterThan(5)
  })

  test("giving up ends a two player match", () => {
    const match = Match.create(5, [0, 1])
    match.forfeit(0)
    expect(match.state.finished).toBe(true)
    expect(match.state.winnerSeat).toBe(1)
  })
})

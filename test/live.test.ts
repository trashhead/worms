import { describe, expect, test } from "bun:test"
import { LIVE_COUNTDOWN_SECONDS, LIVE_FLOOD_AFTER_SECONDS, LIVE_LIVES, LIVE_RESPAWN_SECONDS, TICK_RATE, WATER_LEVEL } from "../shared/constants"
import { LiveMatch } from "../shared/live"

const run = (match: LiveMatch, seconds: number) => {
  for (let i = 0; i < seconds * TICK_RATE; i++) match.step()
}
const started = (seed = 3, seats = [0, 1]) => {
  const match = LiveMatch.create(seed, seats)
  run(match, LIVE_COUNTDOWN_SECONDS)
  return match
}
/** Drops a toy into the sea. */
const drown = (match: LiveMatch, seat: number) => {
  Object.assign(match.state.bears[seat]!, { x: -100, grounded: false })
  match.step()
}

describe("live match", () => {
  test("nothing can be done during the countdown", () => {
    const match = LiveMatch.create(3, [0, 1])
    match.fire(0, { angle: 0, power: 1 })
    expect(match.snapshot().projectiles).toHaveLength(0)
  })

  test("everyone can move and shoot at once, with a reload", () => {
    const match = started()
    match.fire(0, { angle: -Math.PI / 2, power: 1 })
    match.fire(1, { angle: -Math.PI / 2, power: 1 })
    match.fire(0, { angle: -Math.PI / 2, power: 1 })
    expect(match.snapshot().projectiles).toHaveLength(2)
    run(match, 2.1)
    expect(match.state.bears[0]!.reload).toBe(1)
  })

  test("a toy respawns three times and is then out", () => {
    const match = started()
    for (let life = LIVE_LIVES; life > 1; life--) {
      drown(match, 0)
      expect(match.state.bears[0]).toMatchObject({ alive: false, lives: life - 1 })
      run(match, LIVE_RESPAWN_SECONDS + 0.1)
      expect(match.state.bears[0]).toMatchObject({ alive: true, hp: 100, shield: true })
    }
    drown(match, 0)
    expect(match.state.finished).toBe(true)
    expect(match.state.winnerSeat).toBe(1)
  })

  test("the water rises and ends a match where nobody acts", () => {
    const match = started(5)
    run(match, LIVE_FLOOD_AFTER_SECONDS + 200)
    expect(match.snapshot().waterLevel).toBeLessThan(WATER_LEVEL)
    expect(match.state.finished).toBe(true)
  })

  test("works when a seat in the middle is empty", () => {
    const match = started(9, [0, 2])
    expect(match.state.finished).toBe(false)
    match.forfeit(2)
    expect(match.state.winnerSeat).toBe(0)
  })
})

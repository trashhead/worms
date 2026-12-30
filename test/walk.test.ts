import { describe, expect, test } from "bun:test"
import { BEAR_HALF_WIDTH, TICK_RATE } from "../shared/constants"
import { Match } from "../shared/match"

/** Flat ground at y=500, with a ledge of the given height starting at x=520. */
function ledge(height: number) {
  const match = Match.create(1, [0, 1])
  const { terrain, activeBear: bear } = match
  terrain.mask.fill(0)
  for (let x = 0; x < terrain.width; x++) {
    const top = x >= 520 ? 500 - height : 500
    for (let y = top; y < 700; y++) terrain.mask[y * terrain.width + x] = 1
  }
  for (const other of match.state.bears) Object.assign(other, { x: 200, y: 499 })
  Object.assign(bear, { x: 500, y: 499, facing: 1, grounded: true })
  match.begin()
  const run = (ticks: number) => { for (let i = 0; i < ticks; i++) match.step() }
  return { match, bear, run }
}

describe("small edges", () => {
  test.each([3, 6, 8, 10])("walks over a %d px edge", (height) => {
    const { match, bear, run } = ledge(height)
    match.setInput(false, true)
    run(TICK_RATE)
    expect(bear.x).toBeGreaterThan(540)
    expect(Math.floor(bear.y)).toBe(499 - height)
  })

  test("a wall still stops walking", () => {
    const { match, bear, run } = ledge(20)
    match.setInput(false, true)
    run(TICK_RATE)
    expect(bear.x).toBeLessThan(520 - BEAR_HALF_WIDTH + 1)
  })

  test.each([15, 30, 45])("jumps up a %d px ledge from right next to it", (height) => {
    const { match, bear, run } = ledge(height)
    bear.x = 510
    match.jump()
    run(TICK_RATE)
    expect(bear.x).toBeGreaterThan(520)
    expect(Math.floor(bear.y)).toBe(499 - height)
  })
})

import { describe, expect, test } from "bun:test"
import { Bot } from "../shared/bot"
import { LIVE_COUNTDOWN_SECONDS, TICK_RATE, WATER_LEVEL } from "../shared/constants"
import { LiveMatch } from "../shared/live"
import { Match } from "../shared/match"
import { createRandom } from "../shared/random"

/** Plays a turn-based match with bots in every seat. */
function playTurns(seed: number, maxTurns = 150) {
  const match = Match.create(seed, [0, 1])
  const stats = { match, shots: 0, damage: 0, own: 0, hooks: 0, walked: 0, drowned: 0, slowest: 0 }
  const random = createRandom(seed)
  while (!match.state.finished && match.state.turn.number < maxTurns) {
    const bot = new Bot(random)
    const { seat, number } = match.state.turn
    match.begin()
    while (match.state.turn.number === number && !match.state.finished) {
      if (match.phase === "aiming") {
        const { state, terrain, activeBear: bear, secondsLeft } = match
        const start = performance.now()
        const messages = bot.step({
          terrain, bear, secondsLeft, waterLevel: WATER_LEVEL, wind: state.turn.wind, bears: state.bears,
          crates: state.crates ?? [], grenades: state.ammo?.[seat] ?? 0,
        })
        stats.slowest = Math.max(stats.slowest, performance.now() - start)
        for (const message of messages) {
          if (message.type === "input") match.setInput(message.left, message.right)
          if (message.type === "input" && (message.left || message.right)) stats.walked++
          if (message.type === "jump") match.jump()
          if (message.type === "fire") {
            if (message.weapon === "hook") stats.hooks++
            else stats.shots++
            match.fire(message, message.weapon)
          }
        }
      }
      const aiming = match.phase === "aiming"
      for (const event of match.step()) {
        if (event.type === "splash" && event.bearId !== undefined && aiming) stats.drowned++
        if (event.type !== "explosion") continue
        for (const hit of event.explosion.hits) {
          if (match.state.bears[hit.bearId]!.seat === seat) stats.own += hit.damage
          else stats.damage += hit.damage
        }
      }
    }
  }
  return stats
}

describe("bot", () => {
  test("plays whole turn-based matches, hitting others more than itself", () => {
    const all = [1, 2, 3, 4, 5, 6].map((seed) => playTurns(seed))
    if (process.env.BOT_STATS) for (const { match, ...stats } of all) console.log(match.state.turn.number, stats)
    const sum = (key: "shots" | "damage" | "own" | "hooks" | "walked" | "drowned") => all.reduce((total, one) => total + one[key], 0)
    expect(all.every(({ match }) => match.state.finished)).toBe(true)
    expect(sum("damage")).toBeGreaterThan(sum("own") * 4)
    expect(sum("walked")).toBeGreaterThan(0)
    expect(sum("hooks")).toBeGreaterThan(0)
    // Moving about on their own never takes them into the sea.
    expect(sum("drowned")).toBe(0)
  }, 60_000)

  test("plays a live match to the end", () => {
    const match = LiveMatch.create(4, [0, 1, 2])
    const random = createRandom(4)
    const bots = [0, 1, 2].map(() => new Bot(random))
    let shots = 0
    let ticks = 0
    for (; !match.state.finished && ticks < TICK_RATE * 600; ticks++) {
      const { bears, crates, ammo, waterLevel, wind, countdown } = match.snapshot()
      if (countdown === 0) {
        bots.forEach((bot, seat) => {
          for (const message of bot.step({ terrain: match.terrain, waterLevel, wind, bears, crates, bear: bears[seat]!, grenades: ammo[seat] ?? 0 })) {
            if (message.type === "input") match.setInput(seat, message.left, message.right)
            if (message.type === "jump") match.jump(seat)
            if (message.type === "aim") match.setAim(seat, message)
            if (message.type === "fire") {
              if (message.weapon !== "hook") shots++
              match.fire(seat, message, message.weapon)
            }
          }
        })
      }
      match.step()
    }
    if (process.env.BOT_STATS) console.log({ seconds: ticks / TICK_RATE - LIVE_COUNTDOWN_SECONDS, shots, winner: match.state.winnerSeat })
    expect(match.state.finished).toBe(true)
    expect(shots).toBeGreaterThan(10)
  }, 60_000)
})

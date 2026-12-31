import { Service } from "typedi"
import { Bot } from "../../shared/bot"
import { TICK_RATE } from "../../shared/constants"
import { LiveMatch } from "../../shared/live"
import type { ClientMessage } from "../../shared/protocol"
import type { LiveSnapshot, LiveState, MatchEvent } from "../../shared/types"
import { GameRepository, type GameRecord } from "../repositories/GameRepository"
import { EventBus } from "./EventBus"

const TICK_MS = 1000 / TICK_RATE
const SNAPSHOT_EVERY = 2
/** How often a running match is stored, in case the server restarts. */
const SAVE_EVERY = TICK_RATE * 5

interface Running {
  match: LiveMatch
  /** Seat by user id, so input needs no database lookup. */
  seats: Map<string, number>
  timer: ReturnType<typeof setInterval>
}

/** Runs live matches while anyone is there, and stores them when the last one leaves. */
@Service()
export class LiveService {
  private readonly running = new Map<string, Running>()

  constructor(
    private readonly games: GameRepository,
    private readonly bus: EventBus,
  ) {}

  snapshot(gameId: string): LiveSnapshot | null {
    return this.running.get(gameId)?.match.snapshot() ?? null
  }

  /** Starts, or resumes, the match of a game that is being played. */
  ensureRunning(gameId: string): void {
    if (this.running.has(gameId)) return
    const game = this.games.findById(gameId)
    if (!game || game.mode !== "live" || game.status !== "playing" || !game.match) return

    const match = new LiveMatch(game.match as LiveState)
    const seats = new Map(game.players.map((player) => [player.userId, player.seat]))
    const bots = game.players.filter((player) => player.bot).map((player) => ({ seat: player.seat, bot: new Bot() }))
    let last = performance.now()
    let pending = 0
    let ticks = 0
    const timer = setInterval(() => {
      const now = performance.now()
      pending += Math.min(now - last, 250)
      last = now
      while (pending >= TICK_MS && this.running.get(gameId)?.match === match) {
        pending -= TICK_MS
        for (const { seat, bot } of bots) this.stepBot(match, seat, bot)
        this.handle(gameId, match, match.step())
        ticks++
        if (!this.running.has(gameId)) break
        if (ticks % SNAPSHOT_EVERY === 0) this.bus.emit("snapshot", gameId, match.snapshot())
        if (ticks % SAVE_EVERY === 0) this.games.saveMatch(gameId, "playing", match.state)
      }
    }, TICK_MS)
    this.running.set(gameId, { match, seats, timer })
  }

  command(gameId: string, userId: string, message: ClientMessage): void {
    const running = this.running.get(gameId)
    const seat = running?.seats.get(userId)
    if (!running || seat === undefined) return
    this.apply(running.match, seat, message)
  }

  private stepBot(match: LiveMatch, seat: number, bot: Bot): void {
    const { bears, crates, ammo, waterLevel, wind, countdown } = match.snapshot()
    if (countdown > 0) return
    const view = { terrain: match.terrain, waterLevel, wind, bears, crates, bear: bears[seat]!, grenades: ammo[seat] ?? 0 }
    for (const message of bot.step(view)) this.apply(match, seat, message)
  }

  private apply(match: LiveMatch, seat: number, message: ClientMessage): void {
    if (message.type === "input") match.setInput(seat, message.left === true, message.right === true)
    else if (message.type === "jump") match.jump(seat)
    else if (message.type === "aim") match.setAim(seat, message)
    else if (message.type === "fire") match.fire(seat, message, message.weapon)
  }

  releaseInput(gameId: string, userId: string): void {
    this.command(gameId, userId, { type: "input", left: false, right: false })
  }

  /** Nobody is watching: stop the clock and keep the state for later. */
  pause(gameId: string): void {
    const running = this.running.get(gameId)
    if (!running) return
    this.stop(gameId)
    this.games.saveMatch(gameId, "playing", running.match.state)
  }

  forfeit(game: GameRecord, seat: number): void {
    const match = this.running.get(game.id)?.match ?? new LiveMatch(game.match as LiveState)
    this.handle(game.id, match, match.forfeit(seat))
    if (!match.state.finished) this.save(game.id, match)
  }

  stopAll(): void {
    for (const gameId of [...this.running.keys()]) this.pause(gameId)
  }

  private handle(gameId: string, match: LiveMatch, events: MatchEvent[]): void {
    for (const event of events) this.bus.emit("match-event", gameId, event)
    if (!match.state.finished) return
    this.stop(gameId)
    this.save(gameId, match)
  }

  private stop(gameId: string): void {
    clearInterval(this.running.get(gameId)?.timer)
    this.running.delete(gameId)
  }

  private save(gameId: string, match: LiveMatch): void {
    this.games.saveMatch(gameId, match.state.finished ? "finished" : "playing", match.state)
    const game = this.games.findById(gameId)
    this.bus.emit("game-changed", gameId, game?.players.map((player) => player.userId) ?? [])
  }
}

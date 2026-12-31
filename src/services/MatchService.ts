import { Service } from "typedi"
import { Bot, type BotView } from "../../shared/bot"
import { TICK_RATE, WATER_LEVEL } from "../../shared/constants"
import { Match } from "../../shared/match"
import type { ClientMessage } from "../../shared/protocol"
import type { MatchEvent, MatchState, TurnSnapshot } from "../../shared/types"
import { GameRepository, type GameRecord } from "../repositories/GameRepository"
import { EventBus } from "./EventBus"

const TICK_MS = 1000 / TICK_RATE
/** Snapshots go out every other tick (30 Hz). */
const SNAPSHOT_EVERY = 2

interface LiveTurn {
  match: Match
  timer: ReturnType<typeof setInterval>
}

/** Runs the turns in progress. Matches between turns live only in the database. */
@Service()
export class MatchService {
  private readonly live = new Map<string, LiveTurn>()

  constructor(
    private readonly games: GameRepository,
    private readonly bus: EventBus,
  ) {}

  snapshot(gameId: string): TurnSnapshot | null {
    return this.live.get(gameId)?.match.snapshot() ?? null
  }

  /** A command from a player. Ignored unless it is that player's turn. */
  command(gameId: string, userId: string, message: ClientMessage): void {
    const running = this.live.get(gameId)
    if (!running && message.type !== "begin") return

    const game = this.games.findById(gameId)
    if (!game || game.mode !== "turns" || game.status !== "playing" || !game.match) return
    const seat = game.players.find((player) => player.userId === userId)?.seat
    if (seat === undefined || seat !== (game.match as MatchState).turn.seat) return

    if (message.type === "begin") {
      if (!running) this.start(game)
      return
    }
    this.apply(running!.match, message)
  }

  /** Lets a bot play if it is its turn. Called while someone is watching, so its moves are seen. */
  ensureBotTurn(gameId: string): void {
    if (this.live.has(gameId)) return
    const game = this.games.findById(gameId)
    if (!game || game.mode !== "turns" || game.status !== "playing" || !game.match) return
    const { seat } = (game.match as MatchState).turn
    if (game.players.some((player) => player.bot && player.seat === seat)) this.start(game, new Bot())
  }

  private apply(match: Match, message: ClientMessage): void {
    if (message.type === "input") match.setInput(message.left === true, message.right === true)
    else if (message.type === "jump") match.jump()
    else if (message.type === "aim") match.setAim(message)
    else if (message.type === "fire") match.fire(message, message.weapon)
  }

  /** Releases held movement keys, for a player whose connection drops mid-turn. */
  releaseInput(gameId: string, userId: string): void {
    this.command(gameId, userId, { type: "input", left: false, right: false })
  }

  forfeit(game: GameRecord, seat: number): void {
    const running = this.live.get(game.id)?.match
    const match = running ?? new Match(game.match as MatchState)
    const events = match.forfeit(seat)
    const turnEnded = events.some((event) => event.type === "turn-over")
    if (turnEnded || match.state.finished) return this.finishTurn(game.id, match)

    // Someone else gave up and play goes on. A running turn is not stored half-way,
    // so apply the same thing to the stored state.
    if (!running) return this.save(game.id, match)
    const stored = new Match(game.match as MatchState)
    stored.forfeit(seat)
    this.save(game.id, stored)
  }

  stopAll(): void {
    for (const { timer } of this.live.values()) clearInterval(timer)
    this.live.clear()
  }

  private start(game: GameRecord, bot?: Bot): void {
    const match = new Match(game.match as MatchState)
    match.begin()

    let last = performance.now()
    let pending = 0
    let ticks = 0
    const timer = setInterval(() => {
      // Timers are coarse (notably on Windows), so catch up in fixed steps.
      const now = performance.now()
      pending += Math.min(now - last, 250)
      last = now
      while (pending >= TICK_MS && this.live.get(game.id)?.match === match) {
        pending -= TICK_MS
        if (bot && match.phase === "aiming") for (const message of bot.step(botView(match))) this.apply(match, message)
        this.handle(game.id, match, match.step())
        // A bot may already have started the next turn.
        if (++ticks % SNAPSHOT_EVERY === 0 && this.live.get(game.id)?.match === match) {
          this.bus.emit("snapshot", game.id, match.snapshot())
        }
      }
    }, TICK_MS)

    this.live.set(game.id, { match, timer })
    this.bus.emit("snapshot", game.id, match.snapshot())
  }

  private handle(gameId: string, match: Match, events: MatchEvent[]): void {
    for (const event of events) this.bus.emit("match-event", gameId, event)
    if (events.some((event) => event.type === "turn-over")) this.finishTurn(gameId, match)
  }

  private finishTurn(gameId: string, match: Match): void {
    clearInterval(this.live.get(gameId)?.timer)
    this.live.delete(gameId)
    this.save(gameId, match)
  }

  private save(gameId: string, match: Match): void {
    this.games.saveMatch(gameId, match.state.finished ? "finished" : "playing", match.state)
    const game = this.games.findById(gameId)
    this.bus.emit("game-changed", gameId, game?.players.map((player) => player.userId) ?? [])
  }
}

function botView(match: Match): BotView {
  const { state, terrain, activeBear: bear, secondsLeft } = match
  return {
    terrain,
    waterLevel: WATER_LEVEL,
    wind: state.turn.wind,
    bears: state.bears,
    crates: state.crates ?? [],
    bear,
    grenades: state.ammo?.[bear.seat] ?? 0,
    secondsLeft,
  }
}

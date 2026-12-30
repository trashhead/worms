import { randomInt, randomUUID } from "node:crypto"
import { BadRequestError, ForbiddenError, NotFoundError } from "routing-controllers"
import { Service } from "typedi"
import { MAX_PLAYERS, MIN_PLAYERS } from "../../shared/constants"
import { LiveMatch } from "../../shared/live"
import { Match } from "../../shared/match"
import type { GameDetails, GameMode, GameSummary, MatchState, User } from "../../shared/types"
import { GameRepository, type GameRecord } from "../repositories/GameRepository"
import { EventBus } from "./EventBus"
import { LiveService } from "./LiveService"
import { MatchService } from "./MatchService"

/** No 0/O or 1/I, so codes can be read out loud. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

@Service()
export class GameService {
  private readonly online = new Map<string, number>()

  constructor(
    private readonly games: GameRepository,
    private readonly matches: MatchService,
    private readonly live: LiveService,
    private readonly bus: EventBus,
  ) {}

  list(user: User): GameSummary[] {
    return this.games.findByUser(user.id).map((game) => this.summary(game))
  }

  /** Anyone with the game id may look; only players can act. */
  details(gameId: string): GameDetails {
    const game = this.require(gameId)
    return { ...this.summary(game), match: game.match }
  }

  create(user: User, mode: GameMode = "turns"): GameDetails {
    const id = randomUUID()
    let code: string
    do {
      code = Array.from({ length: 5 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("")
    } while (this.games.findByCode(code))
    this.games.create(id, code, user.id, mode)
    this.changed(id, [user.id])
    return this.details(id)
  }

  join(user: User, code: string): GameDetails {
    const game = this.games.findByCode(code.trim().toUpperCase())
    if (!game) throw new NotFoundError("Hittar inget spel med den koden")
    if (game.players.some((player) => player.userId === user.id)) return this.details(game.id)
    if (game.status !== "lobby") throw new BadRequestError("Spelet har redan börjat")
    if (game.players.length >= MAX_PLAYERS) throw new BadRequestError("Spelet är fullt")

    const taken = new Set(game.players.map((player) => player.seat))
    let seat = 0
    while (taken.has(seat)) seat++
    this.games.addPlayer(game.id, user.id, seat)
    this.changed(game.id, [...game.players.map((player) => player.userId), user.id])
    return this.details(game.id)
  }

  start(user: User, gameId: string): GameDetails {
    const game = this.require(gameId)
    if (game.ownerId !== user.id) throw new ForbiddenError("Bara den som skapade spelet kan starta det")
    if (game.status !== "lobby") throw new BadRequestError("Spelet har redan börjat")
    if (game.players.length < MIN_PLAYERS) throw new BadRequestError("Ni måste vara minst två")

    // A live match starts at once, so nobody should be left behind.
    if (game.mode === "live" && game.players.some((player) => !this.online.has(player.userId))) {
      throw new BadRequestError("Alla måste vara här för att starta live")
    }

    const seats = game.players.map((player) => player.seat)
    const Mode = game.mode === "live" ? LiveMatch : Match
    this.games.saveMatch(gameId, "playing", Mode.create(randomInt(2 ** 31), seats).state)
    this.changed(gameId, game.players.map((player) => player.userId))
    return this.details(gameId)
  }

  /** Lobby: leave (the owner closes it). Playing: give up. */
  leave(user: User, gameId: string): void {
    const game = this.require(gameId)
    const player = game.players.find((candidate) => candidate.userId === user.id)
    if (!player) throw new ForbiddenError("Du är inte med i spelet")
    const everyone = game.players.map((candidate) => candidate.userId)

    if (game.status === "playing") {
      return game.mode === "live" ? this.live.forfeit(game, player.seat) : this.matches.forfeit(game, player.seat)
    }
    if (game.status === "finished") throw new BadRequestError("Spelet är redan slut")
    if (game.ownerId === user.id) this.games.delete(gameId)
    else this.games.removePlayer(gameId, user.id)
    this.changed(gameId, everyone)
  }

  setOnline(userId: string, change: 1 | -1): void {
    const count = (this.online.get(userId) ?? 0) + change
    if (count > 0) this.online.set(userId, count)
    else this.online.delete(userId)
  }

  private require(gameId: string): GameRecord {
    const game = this.games.findById(gameId)
    if (!game) throw new NotFoundError("Spelet finns inte längre")
    return game
  }

  private changed(gameId: string, userIds: string[]): void {
    this.bus.emit("game-changed", gameId, userIds)
  }

  private summary(game: GameRecord): GameSummary {
    return {
      id: game.id,
      code: game.code,
      status: game.status,
      mode: game.mode,
      ownerId: game.ownerId,
      players: game.players.map((player) => ({ ...player, online: this.online.has(player.userId) })),
      turnSeat: game.status === "playing" && game.mode === "turns" ? ((game.match as MatchState | null)?.turn.seat ?? null) : null,
      winnerSeat: game.match?.winnerSeat ?? null,
      updatedAt: game.updatedAt,
    }
  }
}

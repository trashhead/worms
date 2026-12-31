import { Service } from "typedi"
import type { GameMode, GameStatus, LiveState, MatchState } from "../../shared/types"
import { BOTS, Database } from "../database"

export interface GameRecord {
  id: string
  code: string
  status: GameStatus
  mode: GameMode
  ownerId: string
  match: MatchState | LiveState | null
  updatedAt: number
  players: { userId: string; name: string; seat: number; bot: boolean }[]
}

interface GameRow {
  id: string
  code: string
  status: GameStatus
  mode: GameMode
  owner_id: string
  match_state: string | null
  updated_at: number
}

@Service()
export class GameRepository {
  constructor(private readonly database: Database) {}

  create(id: string, code: string, ownerId: string, mode: GameMode): void {
    const now = Date.now()
    this.database.db.transaction(() => {
      this.database.db
        .query("INSERT INTO games (id, code, status, mode, owner_id, created_at, updated_at) VALUES (?, ?, 'lobby', ?, ?, ?, ?)")
        .run(id, code, mode, ownerId, now, now)
      this.addPlayer(id, ownerId, 0)
    })()
  }

  findById(id: string): GameRecord | null {
    const row = this.database.db.query<GameRow, [string]>("SELECT * FROM games WHERE id = ?").get(id)
    return row ? this.toRecord(row) : null
  }

  findByCode(code: string): GameRecord | null {
    const row = this.database.db.query<GameRow, [string]>("SELECT * FROM games WHERE code = ?").get(code)
    return row ? this.toRecord(row) : null
  }

  findByUser(userId: string): GameRecord[] {
    return this.database.db
      .query<GameRow, [string]>(
        `SELECT games.* FROM games JOIN game_players ON game_players.game_id = games.id
         WHERE game_players.user_id = ? ORDER BY games.updated_at DESC LIMIT 50`,
      )
      .all(userId)
      .map((row) => this.toRecord(row))
  }

  addPlayer(gameId: string, userId: string, seat: number): void {
    this.database.db.query("INSERT INTO game_players (game_id, user_id, seat) VALUES (?, ?, ?)").run(gameId, userId, seat)
    this.touch(gameId)
  }

  removePlayer(gameId: string, userId: string): void {
    this.database.db.query("DELETE FROM game_players WHERE game_id = ? AND user_id = ?").run(gameId, userId)
    this.touch(gameId)
  }

  saveMatch(gameId: string, status: GameStatus, match: MatchState | LiveState): void {
    this.database.db
      .query("UPDATE games SET status = ?, match_state = ?, updated_at = ? WHERE id = ?")
      .run(status, JSON.stringify(match), Date.now(), gameId)
  }

  delete(gameId: string): void {
    this.database.db.query("DELETE FROM games WHERE id = ?").run(gameId)
  }

  private touch(gameId: string): void {
    this.database.db.query("UPDATE games SET updated_at = ? WHERE id = ?").run(Date.now(), gameId)
  }

  private toRecord(row: GameRow): GameRecord {
    const players = this.database.db
      .query<{ userId: string; name: string; seat: number }, [string]>(
        `SELECT users.id AS userId, users.name AS name, game_players.seat AS seat
         FROM game_players JOIN users ON users.id = game_players.user_id
         WHERE game_players.game_id = ? ORDER BY game_players.seat`,
      )
      .all(row.id)
      .map((player) => ({ ...player, bot: BOTS.some((bot) => bot.id === player.userId) }))
    return {
      id: row.id,
      code: row.code,
      status: row.status,
      mode: row.mode,
      ownerId: row.owner_id,
      match: row.match_state ? (JSON.parse(row.match_state) as MatchState | LiveState) : null,
      updatedAt: row.updated_at,
      players,
    }
  }
}

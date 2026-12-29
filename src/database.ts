import { Database as Sqlite } from "bun:sqlite"
import { Service } from "typedi"

@Service()
export class Database {
  readonly db: Sqlite

  constructor() {
    this.db = new Sqlite(process.env.DATABASE_PATH ?? "kuddkrig.sqlite", { create: true })
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS games (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL,
        owner_id TEXT NOT NULL REFERENCES users(id),
        match_state TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS game_players (
        game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id),
        seat INTEGER NOT NULL,
        PRIMARY KEY (game_id, user_id),
        UNIQUE (game_id, seat)
      );
    `)
  }
}

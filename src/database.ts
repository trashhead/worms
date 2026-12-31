import { Database as Sqlite } from "bun:sqlite"
import { Service } from "typedi"

/** One fewer than fits in a game, since someone has to create it. */
export const BOTS = [
  { id: "bot-1", name: "Bot-Bosse" },
  { id: "bot-2", name: "Bot-Berit" },
  { id: "bot-3", name: "Bot-Bertil" },
]

@Service()
export class Database {
  readonly db: Sqlite

  constructor() {
    this.db = new Sqlite(process.env.DATABASE_PATH ?? "kuddkrig.sqlite", { create: true })
    this.db.exec("PRAGMA journal_mode = WAL;")
    this.upgradeFromTokenColumn()
    this.db.exec("PRAGMA foreign_keys = ON;")
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        google_id TEXT UNIQUE,
        email TEXT,
        picture TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS games (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL,
        mode TEXT NOT NULL DEFAULT 'turns',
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
    // Bots are players like any other, shared by all games.
    for (const bot of BOTS) this.db.query("INSERT OR IGNORE INTO users (id, name, created_at) VALUES (?, ?, 0)").run(bot.id, bot.name)
    this.addColumn("users", "picture", "TEXT")
    this.addColumn("games", "mode", "TEXT NOT NULL DEFAULT 'turns'")
  }

  /** For databases created before the column existed. */
  private addColumn(table: string, column: string, type: string): void {
    const columns = this.db.query<{ name: string }, []>(`PRAGMA table_info(${table})`).all()
    if (!columns.some((existing) => existing.name === column)) this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`)
  }

  /** The first version kept the session token on the user row. Runs with foreign keys off. */
  private upgradeFromTokenColumn(): void {
    const columns = this.db.query<{ name: string }, []>("PRAGMA table_info(users)").all()
    if (!columns.some((column) => column.name === "token_hash")) return
    this.db.transaction(() => {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS sessions (
          token_hash TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at INTEGER NOT NULL
        );
        INSERT OR IGNORE INTO sessions SELECT token_hash, id, created_at FROM users;
        CREATE TABLE users_new (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          google_id TEXT UNIQUE,
          email TEXT,
          created_at INTEGER NOT NULL
        );
        INSERT INTO users_new (id, name, created_at) SELECT id, name, created_at FROM users;
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
      `)
    })()
  }
}

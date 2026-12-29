import { Service } from "typedi"
import type { User } from "../../shared/types"
import { Database } from "../database"

interface UserRow {
  id: string
  name: string
  google_id: string | null
  picture: string | null
}

@Service()
export class UserRepository {
  constructor(private readonly database: Database) {}

  create(id: string, name: string): void {
    this.database.db.query("INSERT INTO users (id, name, created_at) VALUES (?, ?, ?)").run(id, name, Date.now())
  }

  findByGoogleId(googleId: string): User | null {
    return toUser(this.database.db.query<UserRow, [string]>("SELECT * FROM users WHERE google_id = ?").get(googleId))
  }

  findBySession(tokenHash: string): User | null {
    return toUser(
      this.database.db
        .query<UserRow, [string]>("SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE token_hash = ?")
        .get(tokenHash),
    )
  }

  /** Links the account to Google and takes over the name and picture from there. */
  saveGoogleProfile(id: string, profile: { googleId: string; email: string | null; name: string; picture: string | null }): void {
    this.database.db
      .query("UPDATE users SET google_id = ?, email = ?, name = ?, picture = ? WHERE id = ?")
      .run(profile.googleId, profile.email, profile.name, profile.picture, id)
  }

  rename(id: string, name: string): void {
    this.database.db.query("UPDATE users SET name = ? WHERE id = ?").run(name, id)
  }

  addSession(tokenHash: string, userId: string): void {
    this.database.db.query("INSERT INTO sessions (token_hash, user_id, created_at) VALUES (?, ?, ?)").run(tokenHash, userId, Date.now())
  }

  deleteSession(tokenHash: string): void {
    this.database.db.query("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash)
  }
}

function toUser(row: UserRow | null): User | null {
  return row && { id: row.id, name: row.name, google: row.google_id !== null, picture: row.picture }
}

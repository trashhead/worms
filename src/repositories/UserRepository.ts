import { Service } from "typedi"
import type { User } from "../../shared/types"
import { Database } from "../database"

@Service()
export class UserRepository {
  constructor(private readonly database: Database) {}

  create(user: User, tokenHash: string): void {
    this.database.db
      .query("INSERT INTO users (id, name, token_hash, created_at) VALUES (?, ?, ?, ?)")
      .run(user.id, user.name, tokenHash, Date.now())
  }

  findByTokenHash(tokenHash: string): User | null {
    return this.database.db.query<User, [string]>("SELECT id, name FROM users WHERE token_hash = ?").get(tokenHash)
  }

  rename(id: string, name: string): void {
    this.database.db.query("UPDATE users SET name = ? WHERE id = ?").run(name, id)
  }
}

import { createHash, randomBytes, randomUUID } from "node:crypto"
import { BadRequestError } from "routing-controllers"
import { Service } from "typedi"
import type { User } from "../../shared/types"
import { UserRepository } from "../repositories/UserRepository"

export const SESSION_COOKIE = "kk_session"

/** Guest accounts: a name plus a long random token in an HTTP-only cookie. */
@Service()
export class AuthService {
  constructor(private readonly users: UserRepository) {}

  createGuest(name: string): { user: User; token: string } {
    const user = { id: randomUUID(), name: cleanName(name) }
    const token = randomBytes(32).toString("base64url")
    this.users.create(user, hash(token))
    return { user, token }
  }

  rename(user: User, name: string): User {
    const renamed = { id: user.id, name: cleanName(name) }
    this.users.rename(renamed.id, renamed.name)
    return renamed
  }

  userFromCookies(header: string | undefined): User | null {
    const token = header
      ?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${SESSION_COOKIE}=`))
      ?.slice(SESSION_COOKIE.length + 1)
    return token ? this.users.findByTokenHash(hash(token)) : null
  }
}

function hash(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}

function cleanName(name: string): string {
  const cleaned = name.replace(/\s+/g, " ").trim().slice(0, 20)
  if (!cleaned) throw new BadRequestError("Skriv ett namn")
  return cleaned
}

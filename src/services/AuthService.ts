import { createHash, randomBytes, randomUUID } from "node:crypto"
import { BadRequestError, ForbiddenError } from "routing-controllers"
import { Service } from "typedi"
import type { Session, User } from "../../shared/types"
import { UserRepository } from "../repositories/UserRepository"
import { GoogleService, type GoogleProfile } from "./GoogleService"

export const SESSION_COOKIE = "kk_session"

/**
 * Sign-in by guest name or Google. Either way the browser gets a long random token
 * in an HTTP-only cookie.
 */
@Service()
export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly google: GoogleService,
  ) {}

  get providers(): Session["providers"] {
    return { google: this.google.configured, guest: process.env.ALLOW_GUESTS !== "false" }
  }

  createGuest(name: string): { user: User; token: string } {
    if (!this.providers.guest) throw new ForbiddenError("Logga in med Google")
    const user = { id: randomUUID(), name: cleanName(name), google: false, picture: null }
    this.users.create(user.id, user.name)
    return { user, token: this.startSession(user.id) }
  }

  /**
   * Signs in the account belonging to this Google profile. A guest who signs in with
   * Google for the first time keeps their account, and with it their games.
   * Name and picture follow the Google profile.
   */
  signInWithGoogle(profile: GoogleProfile, current: User | null): { user: User; token: string } {
    const name = cleanName(profile.givenName || profile.name || "Spelare")
    let id = this.users.findByGoogleId(profile.sub)?.id
    if (!id) {
      id = current && !current.google ? current.id : randomUUID()
      if (id !== current?.id) this.users.create(id, name)
    }
    this.users.saveGoogleProfile(id, { googleId: profile.sub, email: profile.email, name, picture: profile.picture })
    return { user: { id, name, google: true, picture: profile.picture }, token: this.startSession(id) }
  }

  rename(user: User, name: string): User {
    const renamed = { ...user, name: cleanName(name) }
    this.users.rename(renamed.id, renamed.name)
    return renamed
  }

  userFromCookies(header: string | undefined): User | null {
    const token = readCookie(header, SESSION_COOKIE)
    return token ? this.users.findBySession(hash(token)) : null
  }

  endSession(header: string | undefined): void {
    const token = readCookie(header, SESSION_COOKIE)
    if (token) this.users.deleteSession(hash(token))
  }

  private startSession(userId: string): string {
    const token = randomBytes(32).toString("base64url")
    this.users.addSession(hash(token), userId)
    return token
  }
}

export function readCookie(header: string | undefined, name: string): string | undefined {
  return header
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1)
}

function hash(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}

function cleanName(name: string): string {
  const cleaned = name.replace(/\s+/g, " ").trim().slice(0, 20)
  if (!cleaned) throw new BadRequestError("Skriv ett namn")
  return cleaned
}

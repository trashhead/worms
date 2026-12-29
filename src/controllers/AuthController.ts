import { IsString, MaxLength } from "class-validator"
import { randomBytes } from "node:crypto"
import type { Request, Response } from "express"
import { Authorized, Body, CurrentUser, Get, JsonController, NotFoundError, Patch, Post, QueryParam, Req, Res } from "routing-controllers"
import { Service } from "typedi"
import type { Session, User } from "../../shared/types"
import { AuthService, readCookie, SESSION_COOKIE } from "../services/AuthService"
import { GoogleService } from "../services/GoogleService"

/** Ties the Google callback to the browser that started the sign-in. */
const STATE_COOKIE = "kk_oauth"

class NameBody {
  @IsString()
  @MaxLength(40)
  name!: string
}

const cookieOptions = () => ({ httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production" })

function setSessionCookie(response: Response, token: string): void {
  response.cookie(SESSION_COOKIE, token, { ...cookieOptions(), maxAge: 1000 * 60 * 60 * 24 * 365 })
}

/** Only paths on this site, so the sign-in cannot be used to send people elsewhere. */
function localPath(value: unknown): string {
  return typeof value === "string" && /^\/(?![\/\\])[\w\-/]*$/.test(value) ? value : "/"
}

@Service()
@JsonController("/api/auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly google: GoogleService,
  ) {}

  @Get("/me")
  me(@Req() request: Request): Session {
    return { user: this.auth.userFromCookies(request.headers.cookie), providers: this.auth.providers }
  }

  @Post("/guest")
  guest(@Body() body: NameBody, @Res() response: Response): Response {
    const { user, token } = this.auth.createGuest(body.name)
    setSessionCookie(response, token)
    return response.json({ user })
  }

  @Get("/google")
  startGoogle(@QueryParam("returnTo") returnTo: string, @Res() response: Response): Response {
    if (!this.google.configured) throw new NotFoundError("Google-inloggning är inte påslagen")
    const state = randomBytes(16).toString("base64url")
    response.cookie(STATE_COOKIE, `${state}|${localPath(returnTo)}`, { ...cookieOptions(), maxAge: 1000 * 60 * 10 })
    response.redirect(this.google.authorizationUrl(state))
    return response
  }

  @Get("/google/callback")
  async finishGoogle(
    @QueryParam("code") code: string,
    @QueryParam("state") state: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<Response> {
    const cookie = readCookie(request.headers.cookie, STATE_COOKIE)
    const [expected, returnTo] = decodeURIComponent(cookie ?? "").split("|")
    response.clearCookie(STATE_COOKIE, cookieOptions())
    try {
      if (!code || !expected || state !== expected) throw new Error("Sign-in was cancelled or has expired")
      const profile = await this.google.fetchProfile(code)
      const { token } = this.auth.signInWithGoogle(profile, this.auth.userFromCookies(request.headers.cookie))
      setSessionCookie(response, token)
      response.redirect(localPath(returnTo))
    } catch (error) {
      console.warn("Google sign-in failed:", (error as Error).message)
      response.redirect("/?login=failed")
    }
    return response
  }

  @Post("/logout")
  logout(@Req() request: Request, @Res() response: Response): Response {
    this.auth.endSession(request.headers.cookie)
    response.clearCookie(SESSION_COOKIE, cookieOptions())
    return response.json({ ok: true })
  }

  @Authorized()
  @Patch("/me")
  rename(@CurrentUser() user: User, @Body() body: NameBody): { user: User } {
    return { user: this.auth.rename(user, body.name) }
  }
}

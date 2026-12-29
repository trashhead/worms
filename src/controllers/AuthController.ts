import { IsString, MaxLength } from "class-validator"
import type { Request, Response } from "express"
import { Authorized, Body, CurrentUser, Get, JsonController, Patch, Post, Req, Res } from "routing-controllers"
import { Service } from "typedi"
import type { User } from "../../shared/types"
import { AuthService, SESSION_COOKIE } from "../services/AuthService"

class NameBody {
  @IsString()
  @MaxLength(40)
  name!: string
}

@Service()
@JsonController("/api/auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get("/me")
  me(@Req() request: Request): { user: User | null } {
    return { user: this.auth.userFromCookies(request.headers.cookie) }
  }

  @Post("/guest")
  guest(@Body() body: NameBody, @Res() response: Response): Response {
    const { user, token } = this.auth.createGuest(body.name)
    response.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 1000 * 60 * 60 * 24 * 365,
    })
    return response.json({ user })
  }

  @Authorized()
  @Patch("/me")
  rename(@CurrentUser() user: User, @Body() body: NameBody): { user: User } {
    return { user: this.auth.rename(user, body.name) }
  }
}

import { IsString, Length } from "class-validator"
import { Authorized, Body, CurrentUser, Get, JsonController, Param, Post } from "routing-controllers"
import { Service } from "typedi"
import type { GameDetails, GameSummary, User } from "../../shared/types"
import { GameService } from "../services/GameService"

class JoinBody {
  @IsString()
  @Length(1, 10)
  code!: string
}

@Service()
@Authorized()
@JsonController("/api/games")
export class GameController {
  constructor(private readonly games: GameService) {}

  @Get("/")
  list(@CurrentUser() user: User): GameSummary[] {
    return this.games.list(user)
  }

  @Post("/")
  create(@CurrentUser() user: User): GameDetails {
    return this.games.create(user)
  }

  @Post("/join")
  join(@CurrentUser() user: User, @Body() body: JoinBody): GameDetails {
    return this.games.join(user, body.code)
  }

  @Post("/:id/start")
  start(@CurrentUser() user: User, @Param("id") id: string): GameDetails {
    return this.games.start(user, id)
  }

  @Post("/:id/leave")
  leave(@CurrentUser() user: User, @Param("id") id: string): { ok: true } {
    this.games.leave(user, id)
    return { ok: true }
  }
}

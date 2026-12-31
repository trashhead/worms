import { IsIn, IsOptional, IsString, Length } from "class-validator"
import { Authorized, Body, CurrentUser, Delete, Get, JsonController, Param, Post } from "routing-controllers"
import { Service } from "typedi"
import type { GameDetails, GameMode, GameSummary, User } from "../../shared/types"
import { GameService } from "../services/GameService"

class JoinBody {
  @IsString()
  @Length(1, 10)
  code!: string
}

class CreateBody {
  @IsOptional()
  @IsIn(["turns", "live"])
  mode?: GameMode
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
  create(@CurrentUser() user: User, @Body({ required: false }) body?: CreateBody): GameDetails {
    return this.games.create(user, body?.mode)
  }

  @Post("/join")
  join(@CurrentUser() user: User, @Body() body: JoinBody): GameDetails {
    return this.games.join(user, body.code)
  }

  @Post("/:id/start")
  start(@CurrentUser() user: User, @Param("id") id: string): GameDetails {
    return this.games.start(user, id)
  }

  @Post("/:id/bots")
  addBot(@CurrentUser() user: User, @Param("id") id: string): GameDetails {
    return this.games.addBot(user, id)
  }

  @Delete("/:id/bots/:botId")
  removeBot(@CurrentUser() user: User, @Param("id") id: string, @Param("botId") botId: string): GameDetails {
    return this.games.removeBot(user, id, botId)
  }

  @Post("/:id/leave")
  leave(@CurrentUser() user: User, @Param("id") id: string): { ok: true } {
    this.games.leave(user, id)
    return { ok: true }
  }
}

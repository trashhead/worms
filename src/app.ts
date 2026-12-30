import "reflect-metadata"
import express, { type NextFunction, type Request, type Response } from "express"
import { existsSync } from "node:fs"
import type { Server } from "node:http"
import { join } from "node:path"
import { useContainer, useExpressServer } from "routing-controllers"
import { Container } from "typedi"
import { AuthController } from "./controllers/AuthController"
import { GameController } from "./controllers/GameController"
import { AuthService } from "./services/AuthService"
import { LiveService } from "./services/LiveService"
import { MatchService } from "./services/MatchService"
import { RealtimeService } from "./services/RealtimeService"

useContainer(Container)

export function startServer(port: number): { server: Server; stop: () => void } {
  const app = express()

  useExpressServer(app, {
    controllers: [AuthController, GameController],
    authorizationChecker: (action) => !!Container.get(AuthService).userFromCookies(action.request.headers.cookie),
    currentUserChecker: (action) => Container.get(AuthService).userFromCookies(action.request.headers.cookie),
    defaultErrorHandler: true,
    validation: true,
  })

  const distDir = join(import.meta.dir, "../dist")
  if (existsSync(distDir)) app.use(express.static(distDir))
  app.use((request, response) => {
    // routing-controllers passes on after answering. Handing that to Express would drop the connection.
    if (response.headersSent) return
    if (request.method !== "GET" || request.path.startsWith("/api") || !existsSync(distDir)) {
      response.status(404).json({ message: "Hittades inte" })
      return
    }
    response.sendFile(join(distDir, "index.html"))
  })

  // routing-controllers also passes errors on after answering, and Express would then log them
  // and drop the connection.
  app.use((error: Error, _request: Request, response: Response, _next: NextFunction) => {
    if (response.headersSent) return
    console.error(error)
    response.status(500).json({ message: "Något gick fel" })
  })

  const server = app.listen(port)
  const closeSockets = Container.get(RealtimeService).attach(server)

  return {
    server,
    stop: () => {
      Container.get(MatchService).stopAll()
      Container.get(LiveService).stopAll()
      closeSockets()
      server.close()
    },
  }
}

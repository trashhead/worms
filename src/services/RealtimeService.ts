import type { Server } from "node:http"
import { Service } from "typedi"
import { WebSocket, WebSocketServer } from "ws"
import type { ClientMessage, ServerMessage } from "../../shared/protocol"
import type { Snapshot, User } from "../../shared/types"
import { AuthService } from "./AuthService"
import { EventBus } from "./EventBus"
import { GameService } from "./GameService"
import { LiveService } from "./LiveService"
import { MatchService } from "./MatchService"

interface Client {
  socket: WebSocket
  user: User
  gameId: string | null
  alive: boolean
}

@Service()
export class RealtimeService {
  private readonly clients = new Set<Client>()

  constructor(
    private readonly auth: AuthService,
    private readonly games: GameService,
    private readonly matches: MatchService,
    private readonly live: LiveService,
    private readonly bus: EventBus,
  ) {}

  attach(server: Server): () => void {
    const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 })

    server.on("upgrade", (request, socket, head) => {
      const user = this.auth.userFromCookies(request.headers.cookie)
      if (request.url !== "/ws" || !user || !sameOrigin(request.headers.origin, request.headers.host)) {
        socket.destroy()
        return
      }
      sockets.handleUpgrade(request, socket, head, (ws) => this.accept(ws, user))
    })

    const onChanged = (gameId: string, userIds: string[]) => {
      for (const client of this.clients) {
        if (userIds.includes(client.user.id)) this.send(client, { type: "games-changed" })
      }
      this.broadcastGame(gameId)
    }
    const onSnapshot = (gameId: string, snapshot: Snapshot) =>
      this.broadcast(gameId, { type: "snapshot", gameId, snapshot })
    const onEvent = (gameId: string, event: Extract<ServerMessage, { type: "event" }>["event"]) =>
      this.broadcast(gameId, { type: "event", gameId, event })
    this.bus.on("game-changed", onChanged)
    this.bus.on("snapshot", onSnapshot)
    this.bus.on("match-event", onEvent)

    // Phones drop connections silently when the screen locks.
    const heartbeat = setInterval(() => {
      for (const client of this.clients) {
        if (!client.alive) {
          client.socket.terminate()
          continue
        }
        client.alive = false
        client.socket.ping()
      }
    }, 20_000)

    return () => {
      clearInterval(heartbeat)
      this.bus.off("game-changed", onChanged)
      this.bus.off("snapshot", onSnapshot)
      this.bus.off("match-event", onEvent)
      for (const client of this.clients) client.socket.terminate()
      sockets.close()
    }
  }

  private accept(socket: WebSocket, user: User): void {
    const client: Client = { socket, user, gameId: null, alive: true }
    this.clients.add(client)
    this.games.setOnline(user.id, 1)

    socket.on("pong", () => (client.alive = true))
    socket.on("error", () => socket.terminate())
    socket.on("message", (data) => {
      try {
        this.receive(client, JSON.parse(data.toString()) as ClientMessage)
      } catch (error) {
        console.warn("Bad websocket message", (error as Error).message)
      }
    })
    socket.on("close", () => {
      this.clients.delete(client)
      this.games.setOnline(user.id, -1)
      if (client.gameId) this.leaveGame(client, client.gameId)
    })
  }

  private receive(client: Client, message: ClientMessage): void {
    if (message.type === "watch") {
      const previous = client.gameId
      client.gameId = null
      if (previous && previous !== message.gameId) this.leaveGame(client, previous)
      const game = this.games.details(String(message.gameId))
      client.gameId = game.id
      // Only players set a live match in motion.
      if (game.players.some((player) => player.userId === client.user.id)) this.live.ensureRunning(game.id)
      // Everyone gets the update, so the others see this player come online.
      this.broadcastGame(game.id)
    } else if (message.type === "unwatch") {
      const previous = client.gameId
      client.gameId = null
      if (previous) this.leaveGame(client, previous)
    } else if (client.gameId) {
      // Each service ignores games of the other mode.
      this.live.command(client.gameId, client.user.id, message)
      this.matches.command(client.gameId, client.user.id, message)
    }
  }

  private leaveGame(client: Client, gameId: string): void {
    this.matches.releaseInput(gameId, client.user.id)
    this.live.releaseInput(gameId, client.user.id)
    if (![...this.clients].some((other) => other.gameId === gameId)) this.live.pause(gameId)
    this.broadcastGame(gameId)
  }

  private broadcastGame(gameId: string): void {
    if (![...this.clients].some((client) => client.gameId === gameId)) return
    // A live match that just started needs its loop, with the players already waiting.
    this.live.ensureRunning(gameId)
    let message: ServerMessage
    try {
      message = { type: "game", game: this.games.details(gameId), snapshot: this.live.snapshot(gameId) ?? this.matches.snapshot(gameId) }
    } catch {
      return // Deleted; "games-changed" tells the players.
    }
    this.broadcast(gameId, message)
    this.matches.ensureBotTurn(gameId)
  }

  private broadcast(gameId: string, message: ServerMessage): void {
    const payload = JSON.stringify(message)
    for (const client of this.clients) {
      if (client.gameId === gameId && client.socket.readyState === WebSocket.OPEN) client.socket.send(payload)
    }
  }

  private send(client: Client, message: ServerMessage): void {
    if (client.socket.readyState === WebSocket.OPEN) client.socket.send(JSON.stringify(message))
  }
}

/** Browsers send Origin on WebSocket upgrades and cookies ride along, so reject other sites. */
function sameOrigin(origin: string | undefined, host: string | undefined): boolean {
  // In development the Vite proxy rewrites Host, also when testing from a phone on the LAN.
  if (process.env.NODE_ENV !== "production") return true
  if (!origin) return true // Not a browser.
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

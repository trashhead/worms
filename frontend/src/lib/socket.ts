import type { ClientMessage, ServerMessage } from "../../../shared/protocol"

type Listener = (message: ServerMessage) => void

/** One reconnecting WebSocket for the whole app. */
class Socket {
  private socket: WebSocket | null = null
  private listeners = new Set<Listener>()
  private watching: string | null = null
  private retry: ReturnType<typeof setTimeout> | undefined
  private enabled = false

  connect(): void {
    this.enabled = true
    if (this.socket && this.socket.readyState <= WebSocket.OPEN) return
    clearTimeout(this.retry)
    const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`)
    this.socket = socket
    socket.onopen = () => {
      if (this.watching) this.send({ type: "watch", gameId: this.watching })
      this.emit({ type: "games-changed" })
    }
    socket.onmessage = (event) => this.emit(JSON.parse(event.data) as ServerMessage)
    socket.onclose = () => {
      if (this.enabled && this.socket === socket) this.retry = setTimeout(() => this.connect(), 1500)
    }
  }

  watch(gameId: string | null): void {
    this.watching = gameId
    this.send(gameId ? { type: "watch", gameId } : { type: "unwatch" })
  }

  send(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message))
  }

  listen(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(message: ServerMessage): void {
    for (const listener of this.listeners) listener(message)
  }
}

export const socket = new Socket()

// Phones suspend the connection in the background; come back quickly.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) socket.connect()
})

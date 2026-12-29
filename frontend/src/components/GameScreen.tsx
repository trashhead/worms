import { Box, CircularProgress } from "@mui/material"
import { useEffect, useRef, useState } from "react"
import type { GameDetails, User } from "../../../shared/types"
import { GameClient, type HudState } from "../game/GameClient"
import { navigate } from "../lib/route"
import { socket } from "../lib/socket"
import { Battle } from "./Battle"
import { Lobby } from "./Lobby"

export function GameScreen({ gameId, user, onError }: { gameId: string; user: User; onError: (message: string) => void }) {
  const [game, setGame] = useState<GameDetails | null>(null)
  const [hud, setHud] = useState<HudState | null>(null)
  const client = useRef<GameClient>(null)
  client.current ??= new GameClient()

  useEffect(() => {
    const unlisten = socket.listen((message) => {
      if (message.type === "game" && message.game.id === gameId) {
        setGame(message.game)
        client.current!.update(message.game, message.snapshot, user.id)
      } else if (message.type === "snapshot" && message.gameId === gameId) {
        client.current!.snapshot(message.snapshot)
      } else if (message.type === "event" && message.gameId === gameId) {
        client.current!.event(message.event)
      } else if (message.type === "games-changed") {
        // The host may have closed the lobby while we were in it.
        fetch("/api/games")
          .then((response) => response.json())
          .then((games: { id: string }[]) => {
            if (client.current!.joined && !games.some((entry) => entry.id === gameId)) navigate("/", true)
          })
          .catch(() => {})
      }
    })
    const unsubscribe = client.current!.onHud(setHud)
    socket.watch(gameId)
    return () => {
      unlisten()
      unsubscribe()
      socket.watch(null)
    }
  }, [gameId, user.id])

  if (!game) {
    return (
      <Box sx={{ display: "grid", placeItems: "center", height: "100dvh" }}>
        <CircularProgress />
      </Box>
    )
  }
  if (game.status === "lobby") return <Lobby game={game} user={user} onError={onError} />
  return <Battle game={game} hud={hud} client={client.current} user={user} onError={onError} />
}

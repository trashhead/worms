import { Box, Button, Dialog, DialogActions, DialogTitle, IconButton, Paper, Stack, Typography } from "@mui/material"
import ArrowBack from "@mui/icons-material/ArrowBack"
import CenterFocusStrong from "@mui/icons-material/CenterFocusStrong"
import Flag from "@mui/icons-material/Flag"
import { useEffect, useRef, useState } from "react"
import { TEAM_COLORS } from "../../../shared/constants"
import type { GameDetails, User } from "../../../shared/types"
import type { GameClient, HudState } from "../game/GameClient"
import { api } from "../lib/api"
import { navigate } from "../lib/route"
import { Controls } from "./Controls"

interface Props {
  game: GameDetails
  hud: HudState | null
  client: GameClient
  user: User
  onError: (message: string) => void
}

const glass = { bgcolor: "rgba(255,255,255,0.85)", borderRadius: 3, px: 1.5, py: 0.5 }

export function Battle({ game, hud, client, user, onError }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [confirm, setConfirm] = useState(false)

  useEffect(() => client.mount(canvas.current!), [client])

  const me = game.players.find((player) => player.userId === user.id)
  const current = game.players.find((player) => player.seat === hud?.turn.seat)
  const myTurn = !!me && me.seat === hud?.turn.seat && game.status === "playing"
  const winner = game.players.find((player) => player.seat === game.winnerSeat)
  const wind = hud?.turn.wind ?? 0

  return (
    <Box sx={{ position: "fixed", inset: 0, overflow: "hidden", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" }}>
      <canvas ref={canvas} style={{ width: "100%", height: "100%", display: "block", touchAction: "none" }} />

      <Stack direction="row" spacing={1} sx={{ position: "absolute", top: "calc(8px + env(safe-area-inset-top))", left: 8, right: 8, alignItems: "flex-start", pointerEvents: "none", "& > *": { pointerEvents: "auto" } }}>
        <IconButton aria-label="Mina spel" sx={glass} onClick={() => navigate("/")}><ArrowBack /></IconButton>
        <Stack spacing={0.5}>
          {game.players.map((player) => (
            <Paper key={player.userId} elevation={0} sx={{ ...glass, borderLeft: `6px solid ${TEAM_COLORS[player.seat]}` }}>
              <Typography variant="caption" sx={{ fontWeight: player.seat === hud?.turn.seat ? 800 : 400 }}>
                {player.name} {hud?.teamHp[player.seat] ?? 0} hp{player.online ? "" : " 💤"}
              </Typography>
            </Paper>
          ))}
        </Stack>
        <Box sx={{ flex: 1 }} />
        {game.status === "playing" && hud && (
          <Paper elevation={0} sx={{ ...glass, textAlign: "center", minWidth: 84 }}>
            <Typography variant="h6" sx={{ lineHeight: 1.2, color: hud.secondsLeft <= 10 && hud.phase === "aiming" ? "error.main" : "inherit" }}>
              {hud.secondsLeft}s
            </Typography>
            <Typography variant="caption">
              {wind === 0 ? "vindstilla" : `vind ${wind < 0 ? "◀" : ""} ${Math.round(Math.abs(wind) * 10)} ${wind > 0 ? "▶" : ""}`}
            </Typography>
          </Paper>
        )}
        <IconButton aria-label="Centrera" sx={glass} onClick={() => client.recenter()}><CenterFocusStrong /></IconButton>
        {me && game.status === "playing" && (
          <IconButton aria-label="Ge upp" sx={glass} onClick={() => setConfirm(true)}><Flag /></IconButton>
        )}
      </Stack>

      {game.status === "playing" && hud?.phase === "waiting" && (
        <Box sx={{ position: "absolute", left: 0, right: 0, bottom: "18%", display: "flex", justifyContent: "center", pointerEvents: "none" }}>
          {myTurn ? (
            <Button variant="contained" color="secondary" size="large" sx={{ pointerEvents: "auto", px: 4 }} onClick={() => client.begin()}>
              Din tur, {hud.bearName}! Starta
            </Button>
          ) : (
            <Paper elevation={0} sx={glass}><Typography>Väntar på {current?.name}…</Typography></Paper>
          )}
        </Box>
      )}

      {myTurn && hud?.phase === "aiming" && <Controls client={client} />}

      {game.status === "finished" && (
        <Box sx={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
          <Paper sx={{ p: 3, textAlign: "center", pointerEvents: "auto" }}>
            <Typography variant="h4" sx={{ fontWeight: 800, mb: 2 }}>
              {winner ? (winner.userId === user.id ? "Du vann! 🏆" : `${winner.name} vann!`) : "Oavgjort!"}
            </Typography>
            <Button variant="contained" onClick={() => navigate("/")}>Till mina spel</Button>
          </Paper>
        </Box>
      )}

      <Dialog open={confirm} onClose={() => setConfirm(false)}>
        <DialogTitle>Ge upp matchen?</DialogTitle>
        <DialogActions>
          <Button onClick={() => setConfirm(false)}>Nej</Button>
          <Button color="error" onClick={() => api.leave(game.id).then(() => setConfirm(false), (error: Error) => onError(error.message))}>
            Ge upp
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}

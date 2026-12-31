import { Box, Button, Card, CardContent, Chip, Container, IconButton, Stack, Typography } from "@mui/material"
import Close from "@mui/icons-material/Close"
import SmartToy from "@mui/icons-material/SmartToy"
import { QRCodeSVG } from "qrcode.react"
import { useState } from "react"
import { MAX_PLAYERS, MIN_PLAYERS, TEAM_COLORS, TEAM_NAMES } from "../../../shared/constants"
import type { GameDetails, User } from "../../../shared/types"
import { api } from "../lib/api"
import { navigate } from "../lib/route"

export function Lobby({ game, user, onError }: { game: GameDetails; user: User; onError: (message: string) => void }) {
  const [copied, setCopied] = useState(false)
  const link = `${location.origin}/join/${game.code}`
  const owner = game.ownerId === user.id
  const fail = (error: Error) => onError(error.message)
  const missing = game.mode === "live" && game.players.some((player) => !player.online)

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: "Kuddkrig", text: "Häng med på kuddkrig!", url: link })
      else {
        await navigator.clipboard.writeText(link)
        setCopied(true)
      }
    } catch {
      // Closed the share sheet, or no clipboard over plain http.
    }
  }

  return (
    <Container maxWidth="sm" sx={{ py: 3 }}>
      <Stack spacing={2}>
        <Button sx={{ alignSelf: "flex-start" }} onClick={() => navigate("/")}>‹ Mina spel</Button>
        <Card>
          <CardContent>
            <Stack spacing={2} sx={{ alignItems: "center" }}>
              <Typography color="text.secondary">Spelkod</Typography>
              <Typography variant="h3" sx={{ fontWeight: 800, letterSpacing: 6 }}>{game.code}</Typography>
              <QRCodeSVG value={link} size={160} />
              <Typography variant="body2" color="text.secondary" sx={{ wordBreak: "break-all", textAlign: "center" }}>{link}</Typography>
              <Button variant="outlined" onClick={share}>{copied ? "Länken är kopierad" : "Dela inbjudan"}</Button>
            </Stack>
          </CardContent>
        </Card>

        <Typography color="text.secondary">
          {game.mode === "live"
            ? "Live: en mjukis var och alla spelar samtidigt. Tre respawns, och efter tre minuter stiger vattnet."
            : "Turbaserat: tre mjukisar var och en tur i taget."}
        </Typography>
        <Typography variant="h6">Spelare ({game.players.length}/{MAX_PLAYERS})</Typography>
        {game.players.map((player) => (
          <Stack key={player.userId} direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Box sx={{ width: 16, height: 16, borderRadius: "50%", bgcolor: TEAM_COLORS[player.seat] }} />
            <Typography sx={{ flex: 1 }}>{player.name} · {TEAM_NAMES[player.seat]}</Typography>
            {!player.online && <Chip size="small" label="inte här" />}
            {player.bot && owner && (
              <IconButton size="small" aria-label={`Ta bort ${player.name}`} onClick={() => api.removeBot(game.id, player.userId).catch(fail)}>
                <Close fontSize="small" />
              </IconButton>
            )}
          </Stack>
        ))}
        {owner && game.players.length < MAX_PLAYERS && (
          <Button variant="outlined" startIcon={<SmartToy />} onClick={() => api.addBot(game.id).catch(fail)}>
            Lägg till bot
          </Button>
        )}

        {owner ? (
          <Button variant="contained" size="large" disabled={game.players.length < MIN_PLAYERS || missing} onClick={() => api.start(game.id).catch(fail)}>
            {game.players.length < MIN_PLAYERS ? "Väntar på motståndare…" : missing ? "Väntar på att alla är här…" : "Starta spelet"}
          </Button>
        ) : (
          <Typography sx={{ textAlign: "center" }}>Väntar på att spelet ska startas…</Typography>
        )}
        <Button color="error" onClick={() => api.leave(game.id).then(() => navigate("/"), fail)}>
          {owner ? "Stäng spelet" : "Lämna"}
        </Button>
      </Stack>
    </Container>
  )
}

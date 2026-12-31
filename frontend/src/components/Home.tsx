import { Box, Button, Card, CardActionArea, CardContent, Chip, Container, Stack, TextField, Typography } from "@mui/material"
import { useCallback, useEffect, useState } from "react"
import { TEAM_COLORS } from "../../../shared/constants"
import type { GameSummary, Session, User } from "../../../shared/types"
import { api } from "../lib/api"
import { navigate } from "../lib/route"
import { socket } from "../lib/socket"
import QrCodeScanner from "@mui/icons-material/QrCodeScanner"
import { InstallButton } from "./InstallButton"
import { QrScanner } from "./QrScanner"
import { UserMenu } from "./UserMenu"
import { Version } from "./Version"

interface Props {
  user: User
  providers: Session["providers"]
  onError: (message: string) => void
}

export function Home({ user, providers, onError }: Props) {
  const [games, setGames] = useState<GameSummary[]>([])
  const [code, setCode] = useState("")
  const [scanning, setScanning] = useState(false)

  const refresh = useCallback(() => {
    api.games().then(setGames, (error: Error) => onError(error.message))
  }, [onError])

  useEffect(() => {
    refresh()
    return socket.listen((message) => message.type === "games-changed" && refresh())
  }, [refresh])

  const open = (request: Promise<{ id: string }>) =>
    request.then((game) => navigate(`/game/${game.id}`), (error: Error) => onError(error.message))

  const myTurn = (game: GameSummary) => game.players.find((player) => player.userId === user.id)?.seat === game.turnSeat
  // Bots play once someone is watching, so such a game is waiting for us to open it.
  const botTurn = (game: GameSummary) => game.players.some((player) => player.bot && player.seat === game.turnSeat)
  const rank = (game: GameSummary) => (game.status === "playing" ? (myTurn(game) || botTurn(game) || game.mode === "live" ? 0 : 1) : game.status === "lobby" ? 2 : 3)
  const sorted = [...games].sort((a, b) => rank(a) - rank(b) || b.updatedAt - a.updatedAt)

  return (
    <Container maxWidth="sm" sx={{ py: 3 }}>
      <Stack spacing={2}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <img src="/favicon.svg" alt="" width={56} height={56} />
          <Box sx={{ flex: 1 }}>
            <Typography variant="h5" sx={{ fontWeight: 800 }}>Kuddkrig</Typography>
            <Typography color="text.secondary">Hej {user.name}!</Typography>
          </Box>
          <UserMenu user={user} providers={providers} onError={onError} />
        </Stack>

        <Stack direction="row" spacing={1}>
          <Button fullWidth variant="contained" size="large" onClick={() => open(api.create("turns"))}>
            Nytt turbaserat
          </Button>
          <Button fullWidth variant="contained" color="secondary" size="large" onClick={() => open(api.create("live"))}>
            Nytt live
          </Button>
        </Stack>
        <Stack
          component="form"
          direction="row"
          spacing={1}
          onSubmit={(event) => {
            event.preventDefault()
            void open(api.join(code))
          }}
        >
          <TextField fullWidth size="small" label="Spelkod" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())}
            sx={{ "& .MuiInputBase-root": { bgcolor: "white" } }} slotProps={{ htmlInput: { maxLength: 5, autoCapitalize: "characters" } }} />
          <Button type="submit" variant="outlined" disabled={code.length < 5} sx={{ flexShrink: 0, whiteSpace: "nowrap" }}>Gå med</Button>
        </Stack>

        <Button variant="outlined" startIcon={<QrCodeScanner />} onClick={() => setScanning(true)}>
          Skanna QR-kod
        </Button>
        {scanning && (
          <QrScanner
            onClose={() => setScanning(false)}
            onCode={(scanned) => {
              setScanning(false)
              void open(api.join(scanned))
            }}
          />
        )}

        <Typography variant="h6">Mina spel</Typography>
        {sorted.length === 0 && <Typography color="text.secondary">Inga spel än. Starta ett och bjud in en kompis.</Typography>}
        {sorted.map((game) => (
          <Card key={game.id}>
            <CardActionArea onClick={() => navigate(`/game/${game.id}`)}>
              <CardContent>
                <Stack direction="row" spacing={1} sx={{ justifyContent: "space-between", alignItems: "center" }}>
                  <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.5 }}>
                    {game.players.map((player) => (
                      <Chip key={player.userId} size="small" label={player.name} sx={{ bgcolor: TEAM_COLORS[player.seat], color: "white" }} />
                    ))}
                  </Stack>
                  <Status game={game} user={user} myTurn={myTurn(game)} botTurn={botTurn(game)} />
                </Stack>
              </CardContent>
            </CardActionArea>
          </Card>
        ))}
        <InstallButton />
        <Version />
      </Stack>
    </Container>
  )
}

function Status({ game, user, myTurn, botTurn }: { game: GameSummary; user: User; myTurn: boolean; botTurn: boolean }) {
  if (game.status === "lobby") return <Chip label={`Väntar · ${game.code}`} />
  if (game.status === "playing" && game.mode === "live") return <Chip color="secondary" label="Live pågår" />
  if (game.status === "playing" && botTurn) return <Chip color="secondary" label="Botens tur" />
  if (game.status === "playing") return myTurn ? <Chip color="secondary" label="Din tur!" /> : <Chip variant="outlined" label="Deras tur" />
  const me = game.players.find((player) => player.userId === user.id)
  return <Chip variant="outlined" label={game.winnerSeat === null ? "Oavgjort" : game.winnerSeat === me?.seat ? "Du vann 🏆" : "Förlust"} />
}

import { Alert, Box, CircularProgress, Snackbar } from "@mui/material"
import { useEffect, useState } from "react"
import type { Session, User } from "../../shared/types"
import { GameScreen } from "./components/GameScreen"
import { Home } from "./components/Home"
import { Welcome } from "./components/Welcome"
import { api } from "./lib/api"
import { navigate, usePath } from "./lib/route"
import { socket } from "./lib/socket"

export function App() {
  const path = usePath()
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [providers, setProviders] = useState<Session["providers"]>({ google: false, guest: true })
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.me().then(
      ({ user, providers }) => {
        setProviders(providers)
        setUser(user)
        if (new URLSearchParams(location.search).get("login") === "failed") {
          setError("Inloggningen med Google misslyckades")
          navigate(location.pathname, true)
        }
      },
      () => setError("Når inte servern"),
    )
  }, [])

  useEffect(() => {
    if (user) socket.connect()
  }, [user])

  // Invite links: /join/ABCDE
  const invite = path.match(/^\/join\/([A-Za-z0-9]+)/)?.[1]
  useEffect(() => {
    if (!user || !invite) return
    api.join(invite).then(
      (game) => navigate(`/game/${game.id}`, true),
      (reason: Error) => {
        setError(reason.message)
        navigate("/", true)
      },
    )
  }, [user, invite])

  const gameId = path.match(/^\/game\/([\w-]+)/)?.[1]

  return (
    <>
      {user === undefined || (user && invite) ? (
        <Box sx={{ display: "grid", placeItems: "center", height: "100dvh" }}>
          <CircularProgress />
        </Box>
      ) : !user ? (
        <Welcome providers={providers} onDone={setUser} onError={setError} invited={!!invite} />
      ) : gameId ? (
        <GameScreen key={gameId} gameId={gameId} user={user} onError={setError} />
      ) : (
        <Home user={user} providers={providers} onError={setError} />
      )}
      <Snackbar open={!!error} autoHideDuration={5000} onClose={() => setError(null)} anchorOrigin={{ vertical: "top", horizontal: "center" }}>
        <Alert severity="warning" variant="filled" onClose={() => setError(null)}>
          {error}
        </Alert>
      </Snackbar>
    </>
  )
}

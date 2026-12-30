import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from "@mui/material"
import { useRegisterSW } from "virtual:pwa-register/react"

/** How often an open app asks whether a new release is out. */
const CHECK_EVERY_MS = 60_000

/** Registers the service worker and offers to reload when a new release has been downloaded. */
export function UpdateDialog() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return
      const check = () => void registration.update().catch(() => {})
      setInterval(check, CHECK_EVERY_MS)
      // An installed app is mostly brought back from the background, not loaded anew.
      document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && check())
    },
  })

  return (
    <Dialog open={needRefresh} onClose={() => setNeedRefresh(false)}>
      <DialogTitle>Ny version finns</DialogTitle>
      <DialogContent>
        <DialogContentText>Uppdatera för att få det senaste. Spelet finns kvar.</DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setNeedRefresh(false)}>Senare</Button>
        <Button variant="contained" onClick={() => void updateServiceWorker(true)}>
          Uppdatera
        </Button>
      </DialogActions>
    </Dialog>
  )
}

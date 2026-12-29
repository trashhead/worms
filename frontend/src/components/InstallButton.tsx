import { Button, Typography } from "@mui/material"
import { useEffect, useState } from "react"

interface InstallPrompt extends Event {
  prompt(): Promise<void>
}

// The event can fire before React has mounted, so catch it at module load.
let deferred: InstallPrompt | null = null
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault()
  deferred = event as InstallPrompt
  window.dispatchEvent(new Event("kk-installable"))
})

export function InstallButton() {
  const [prompt, setPrompt] = useState(deferred)
  useEffect(() => {
    const update = () => setPrompt(deferred)
    window.addEventListener("kk-installable", update)
    return () => window.removeEventListener("kk-installable", update)
  }, [])

  const installed = window.matchMedia("(display-mode: standalone)").matches
  if (installed) return null
  if (prompt) {
    return (
      <Button variant="outlined" onClick={() => void prompt.prompt().then(() => setPrompt((deferred = null)))}>
        Installera appen
      </Button>
    )
  }
  // Safari on iOS has no install prompt.
  if (/iPhone|iPad/.test(navigator.userAgent)) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center" }}>
        Installera: tryck på Dela och välj ”Lägg till på hemskärmen”.
      </Typography>
    )
  }
  return null
}

import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material"
import { useEffect, useRef, useState } from "react"
import { inviteCode } from "../lib/invite"

/** Camera view that reads an invite QR code. Cameras need HTTPS or localhost. */
export function QrScanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const found = useRef(onCode)
  found.current = onCode

  useEffect(() => {
    if (!video) return
    let stream: MediaStream | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera support")
      // Loaded on demand: most visits never scan anything.
      const [{ default: jsQR }, camera] = await Promise.all([
        import("jsqr"),
        navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }),
      ])
      stream = camera
      if (stopped) return camera.getTracks().forEach((track) => track.stop())
      video.srcObject = camera
      await video.play()

      const canvas = document.createElement("canvas")
      const context = canvas.getContext("2d", { willReadFrequently: true })!
      const scan = () => {
        if (stopped) return
        if (video.videoWidth) {
          const scale = Math.min(1, 640 / video.videoWidth)
          canvas.width = video.videoWidth * scale
          canvas.height = video.videoHeight * scale
          context.drawImage(video, 0, 0, canvas.width, canvas.height)
          const image = context.getImageData(0, 0, canvas.width, canvas.height)
          const result = jsQR(image.data, image.width, image.height)
          if (result) {
            const code = inviteCode(result.data)
            if (code) return found.current(code)
            setProblem("Det där är ingen inbjudan till Kuddkrig")
          }
        }
        timer = setTimeout(scan, 150)
      }
      scan()
    }

    start().catch((error: Error) => {
      if (stopped) return
      setProblem(
        error.name === "NotAllowedError"
          ? "Du behöver tillåta kameran för att kunna skanna"
          : "Kunde inte starta kameran. Skriv in spelkoden i stället.",
      )
    })

    return () => {
      stopped = true
      clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [video])

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Skanna inbjudan</DialogTitle>
      <DialogContent>
        <Box component="video" ref={setVideo} muted playsInline sx={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 2, bgcolor: "black" }} />
        <Typography variant="body2" color={problem ? "error" : "text.secondary"} sx={{ mt: 1, textAlign: "center" }}>
          {problem ?? "Rikta kameran mot kompisens QR-kod"}
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Avbryt</Button>
      </DialogActions>
    </Dialog>
  )
}

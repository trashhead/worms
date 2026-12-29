import { Box, Button, Card, CardContent, Stack, TextField, Typography } from "@mui/material"
import { useState } from "react"
import type { User } from "../../../shared/types"
import { api } from "../lib/api"

export function Welcome(props: { invited: boolean; onDone: (user: User) => void; onError: (message: string) => void }) {
  const [name, setName] = useState("")

  return (
    <Box sx={{ display: "grid", placeItems: "center", minHeight: "100dvh", p: 2 }}>
      <Card sx={{ width: "100%", maxWidth: 360 }}>
        <CardContent>
          <Stack
            component="form"
            spacing={2}
            sx={{ alignItems: "center" }}
            onSubmit={(event) => {
              event.preventDefault()
              api.guest(name).then(({ user }) => props.onDone(user), (error: Error) => props.onError(error.message))
            }}
          >
            <img src="/favicon.svg" alt="" width={96} height={96} />
            <Typography variant="h4" sx={{ fontWeight: 800 }}>Kuddkrig</Typography>
            <Typography color="text.secondary" sx={{ textAlign: "center" }}>
              {props.invited ? "Du är inbjuden! Vad heter du?" : "Vad heter du?"}
            </Typography>
            <TextField fullWidth autoFocus label="Namn" value={name} onChange={(event) => setName(event.target.value)} slotProps={{ htmlInput: { maxLength: 20 } }} />
            <Button fullWidth type="submit" variant="contained" size="large" disabled={!name.trim()}>
              Spela
            </Button>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  )
}

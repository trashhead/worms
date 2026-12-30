import { Box, Button, Card, CardContent, Divider, Stack, TextField, Typography } from "@mui/material"
import { useState } from "react"
import type { Session, User } from "../../../shared/types"
import { api, googleSignInUrl } from "../lib/api"
import { Version } from "./Version"

interface Props {
  invited: boolean
  providers: Session["providers"]
  onDone: (user: User) => void
  onError: (message: string) => void
}

export function Welcome(props: Props) {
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
              {props.invited ? "Du är inbjuden!" : "Turbaserat mjukisdjurskrig"}
            </Typography>
            {props.providers.google && (
              <Button fullWidth variant="contained" size="large" href={googleSignInUrl()}>
                Logga in med Google
              </Button>
            )}
            {props.providers.google && props.providers.guest && <Divider flexItem>eller</Divider>}
            {props.providers.guest && (
              <>
                <TextField fullWidth label="Ditt namn" value={name} onChange={(event) => setName(event.target.value)} slotProps={{ htmlInput: { maxLength: 20 } }} />
                <Button fullWidth type="submit" variant={props.providers.google ? "outlined" : "contained"} size="large" disabled={!name.trim()}>
                  Spela som gäst
                </Button>
              </>
            )}
            <Version />
          </Stack>
        </CardContent>
      </Card>
    </Box>
  )
}

import { Typography } from "@mui/material"

export function Version() {
  return (
    <Typography variant="caption" color="text.secondary" sx={{ display: "block", textAlign: "center" }}>
      Version {__APP_VERSION__}
    </Typography>
  )
}

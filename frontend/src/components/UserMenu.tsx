import { Avatar, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, ListItemIcon, Menu, MenuItem, Typography } from "@mui/material"
import Login from "@mui/icons-material/Login"
import Logout from "@mui/icons-material/Logout"
import { useState } from "react"
import type { Session, User } from "../../../shared/types"
import { api, googleSignInUrl } from "../lib/api"

interface Props {
  user: User
  providers: Session["providers"]
  onError: (message: string) => void
}

/** The player's avatar, with signing in and out behind it. */
export function UserMenu({ user, providers, onError }: Props) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [confirm, setConfirm] = useState(false)

  // A full reload, so the old account's WebSocket is dropped too.
  const logout = () => api.logout().then(() => location.assign("/"), (error: Error) => onError(error.message))

  return (
    <>
      <IconButton aria-label="Mitt konto" onClick={(event) => setAnchor(event.currentTarget)} sx={{ p: 0.5 }}>
        <Avatar src={user.picture ?? undefined} alt={user.name} slotProps={{ img: { referrerPolicy: "no-referrer" } }} sx={{ width: 48, height: 48, bgcolor: "primary.main" }}>
          {user.name.charAt(0).toUpperCase()}
        </Avatar>
      </IconButton>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }}>
        <Typography sx={{ px: 2, py: 0.5, fontWeight: 700 }}>{user.name}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ px: 2, pb: 1 }}>{user.google ? "Inloggad med Google" : "Gäst"}</Typography>
        {!user.google && providers.google && (
          <MenuItem component="a" href={googleSignInUrl()}>
            <ListItemIcon><Login fontSize="small" /></ListItemIcon>
            Logga in med Google
          </MenuItem>
        )}
        <MenuItem onClick={() => { setAnchor(null); if (user.google) void logout(); else setConfirm(true) }}>
          <ListItemIcon><Logout fontSize="small" /></ListItemIcon>
          Logga ut
        </MenuItem>
      </Menu>
      <Dialog open={confirm} onClose={() => setConfirm(false)}>
        <DialogTitle>Logga ut som gäst?</DialogTitle>
        <DialogContent>Ett gästkonto går inte att logga in på igen, så du förlorar dina spel.</DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirm(false)}>Avbryt</Button>
          <Button color="error" onClick={() => void logout()}>Logga ut</Button>
        </DialogActions>
      </Dialog>
    </>
  )
}

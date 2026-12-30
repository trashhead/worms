import { CssBaseline, GlobalStyles, ThemeProvider, createTheme } from "@mui/material"
import { createRoot } from "react-dom/client"
import { App } from "./App"
import { UpdateDialog } from "./components/UpdateDialog"

const theme = createTheme({
  palette: { primary: { main: "#2b6cb0" }, secondary: { main: "#e0803a" }, background: { default: "#cfeafc" } },
  shape: { borderRadius: 14 },
  typography: { fontFamily: "ui-rounded, 'Nunito', 'Segoe UI', system-ui, sans-serif", button: { textTransform: "none", fontWeight: 700 } },
})

createRoot(document.getElementById("root")!).render(
  <ThemeProvider theme={theme}>
    <CssBaseline />
    <GlobalStyles styles={{ "html, body": { overscrollBehavior: "none" } }} />
    <App />
    <UpdateDialog />
  </ThemeProvider>,
)

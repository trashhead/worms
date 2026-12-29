import { startServer } from "./app"

const port = Number(process.env.PORT ?? 3000)
const { stop } = startServer(port)
console.log(`Kuddkrig körs på http://localhost:${port}`)

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    stop()
    process.exit(0)
  })
}

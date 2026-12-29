import { afterAll, expect, test } from "bun:test"
import type { ServerMessage } from "../shared/protocol"

process.env.DATABASE_PATH = ":memory:"
const { startServer } = await import("../src/app")
const { server, stop } = startServer(0)
await new Promise((resolve) => (server.listening ? resolve(null) : server.once("listening", resolve)))
const port = (server.address() as { port: number }).port
const base = `http://localhost:${port}`
afterAll(stop)

async function guest(name: string) {
  const response = await fetch(`${base}/api/auth/guest`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name }),
  })
  expect(response.status).toBe(200)
  const cookie = response.headers.get("set-cookie")!.split(";")[0]!
  const call = async (path: string, body?: unknown, method = "POST") => {
    const result = await fetch(`${base}${path}`, {
      method,
      headers: { cookie, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    })
    return { status: result.status, body: (await result.json()) as any }
  }
  return { cookie, call }
}

function connect(cookie: string) {
  const socket = new WebSocket(`ws://localhost:${port}/ws`, { headers: { cookie } } as any)
  const messages: ServerMessage[] = []
  socket.onmessage = (event) => messages.push(JSON.parse(String(event.data)))
  const waitFor = async (match: (message: ServerMessage) => boolean, timeout = 15_000) => {
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      const found = messages.find(match)
      if (found) return found
      await Bun.sleep(10)
    }
    throw new Error("timed out")
  }
  const open = new Promise((resolve) => (socket.onopen = resolve))
  return { socket, messages, waitFor, open, send: (data: unknown) => socket.send(JSON.stringify(data)) }
}

test("requires a session", async () => {
  const response = await fetch(`${base}/api/games`)
  expect(response.status).toBe(401)
  await response.text()
})

test("two players create, join, start and play a turn", async () => {
  const anna = await guest("Anna")
  const bo = await guest("Bo")

  const created = await anna.call("/api/games")
  expect(created.status).toBe(200)
  const { id, code } = created.body

  expect((await anna.call(`/api/games/${id}/start`)).status).toBe(400)
  expect((await bo.call("/api/games/join", { code: code.toLowerCase() })).status).toBe(200)
  expect((await bo.call(`/api/games/${id}/start`)).status).toBe(403)
  const started = await anna.call(`/api/games/${id}/start`)
  expect(started.body.status).toBe("playing")

  const sockets = [connect(anna.cookie), connect(bo.cookie)]
  await Promise.all(sockets.map((socket) => socket.open))
  for (const socket of sockets) socket.send({ type: "watch", gameId: id })
  await Promise.all(sockets.map((socket) => socket.waitFor((message) => message.type === "game")))

  const turnSeat = started.body.match.turn.seat
  const [active, waiting] = turnSeat === 0 ? sockets : [sockets[1]!, sockets[0]!]

  // Only the player whose turn it is may start it.
  waiting!.send({ type: "begin" })
  await Bun.sleep(100)
  expect(waiting!.messages.some((message) => message.type === "snapshot")).toBe(false)

  active!.send({ type: "begin" })
  await waiting!.waitFor((message) => message.type === "snapshot")
  active!.send({ type: "fire", angle: -Math.PI / 2, power: 0.1 })
  await waiting!.waitFor((message) => message.type === "game" && message.game.match!.turn.number === 2)

  const games = await anna.call("/api/games", undefined, "GET")
  expect(games.body[0].turnSeat).not.toBe(turnSeat)

  expect((await bo.call(`/api/games/${id}/leave`)).status).toBe(200)
  await waiting!.waitFor((message) => message.type === "game" && message.game.status === "finished")
  for (const socket of sockets) socket.socket.close()
}, 40_000)

for (const whoGivesUp of ["current", "other"] as const) {
  test(`giving up is stored when it is the ${whoGivesUp} player`, async () => {
    const players = [await guest("Cia"), await guest("Dan")]
    const { id, code } = (await players[0]!.call("/api/games")).body
    await players[1]!.call("/api/games/join", { code })
    const turn = (await players[0]!.call(`/api/games/${id}/start`)).body.match.turn.seat
    const seat = whoGivesUp === "current" ? turn : 1 - turn
    await players[seat]!.call(`/api/games/${id}/leave`)
    const [game] = (await players[0]!.call("/api/games", undefined, "GET")).body
    expect(game.status).toBe("finished")
    expect(game.winnerSeat).toBe(1 - seat)
  })
}

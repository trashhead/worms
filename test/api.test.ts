import { afterAll, expect, test } from "bun:test"
import type { ServerMessage } from "../shared/protocol"

process.env.DATABASE_PATH = ":memory:"
process.env.GOOGLE_CLIENT_ID = "test-client"
process.env.GOOGLE_CLIENT_SECRET = "test-secret"
process.env.GOOGLE_REDIRECT_URI = "http://localhost/api/auth/google/callback"

// Stand in for Google: the sign-in code is used as the Google user id.
const realFetch = globalThis.fetch
globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input)
  if (url.startsWith("https://oauth2.googleapis.com/")) return Response.json({ access_token: init.body.get("code") })
  if (url.startsWith("https://openidconnect.googleapis.com/")) {
    const sub = init.headers.authorization.slice("Bearer ".length)
    return Response.json({ sub, email: `${sub}@example.com`, given_name: "Gina", picture: "https://example.com/gina.png" })
  }
  return realFetch(input, init)
}) as typeof fetch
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

  const turnSeat = (started.body.match.turn.seat as number)
  const [active, waiting] = turnSeat === 0 ? sockets : [sockets[1]!, sockets[0]!]

  // Only the player whose turn it is may start it.
  waiting!.send({ type: "begin" })
  await Bun.sleep(100)
  expect(waiting!.messages.some((message) => message.type === "snapshot")).toBe(false)

  active!.send({ type: "begin" })
  await waiting!.waitFor((message) => message.type === "snapshot")
  active!.send({ type: "fire", angle: -Math.PI / 2, power: 0.1 })
  await waiting!.waitFor((message) => message.type === "game" && (message.game.match as any).turn.number === 2)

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

/** Goes through the redirect to Google and back, returning the new session cookie. */
async function googleSignIn(code: string, cookie = "", returnTo = "/join/ABCDE") {
  const start = await fetch(`${base}/api/auth/google?returnTo=${encodeURIComponent(returnTo)}`, { redirect: "manual" })
  const state = new URL(start.headers.get("location")!).searchParams.get("state")!
  const stateCookie = start.headers.get("set-cookie")!.split(";")[0]!
  const done = await fetch(`${base}/api/auth/google/callback?code=${code}&state=${state}`, {
    redirect: "manual",
    headers: { cookie: [cookie, stateCookie].filter(Boolean).join("; ") },
  })
  const session = done.headers.getSetCookie().find((value) => value.startsWith("kk_session="))!.split(";")[0]!
  return { session, location: done.headers.get("location") }
}

async function me(cookie: string) {
  return ((await (await fetch(`${base}/api/auth/me`, { headers: { cookie } })).json()) as any).user
}

test("a guest keeps their games when signing in with Google, on any device", async () => {
  const guestPlayer = await guest("Erik")
  const { id } = (await guestPlayer.call("/api/games")).body
  const before = await me(guestPlayer.cookie)

  const phone = await googleSignIn("google-erik", guestPlayer.cookie)
  expect(phone.location).toBe("/join/ABCDE")
  expect(await me(phone.session)).toEqual({ id: before.id, name: "Gina", google: true, picture: "https://example.com/gina.png" })

  const laptop = await googleSignIn("google-erik")
  expect((await me(laptop.session)).id).toBe(before.id)
  expect((await me(phone.session)).id).toBe(before.id)
  const games = await fetch(`${base}/api/games`, { headers: { cookie: laptop.session } })
  expect(((await games.json()) as any)[0].id).toBe(id)

  await fetch(`${base}/api/auth/logout`, { method: "POST", headers: { cookie: phone.session } })
  expect(await me(phone.session)).toBeNull()
  expect((await me(laptop.session)).id).toBe(before.id)
})

test("Google sign-in refuses a forged callback and foreign return addresses", async () => {
  const forged = await fetch(`${base}/api/auth/google/callback?code=x&state=guessed`, { redirect: "manual" })
  expect(forged.headers.get("location")).toBe("/?login=failed")
  expect(forged.headers.getSetCookie().some((value) => value.startsWith("kk_session="))).toBe(false)
  expect((await googleSignIn("google-other", "", "//evil.example")).location).toBe("/")
})

test("a live game runs while players are there, and everyone can act", async () => {
  const players = [await guest("Liv"), await guest("Max")]
  const created = (await players[0]!.call("/api/games", { mode: "live" })).body
  expect(created.mode).toBe("live")
  await players[1]!.call("/api/games/join", { code: created.code })

  // Everyone has to be in the lobby.
  expect((await players[0]!.call(`/api/games/${created.id}/start`)).status).toBe(400)
  const sockets = players.map((player) => connect(player.cookie))
  await Promise.all(sockets.map((socket) => socket.open))
  for (const socket of sockets) socket.send({ type: "watch", gameId: created.id })
  await sockets[1]!.waitFor((message) => message.type === "game")
  await Bun.sleep(100)
  expect((await players[0]!.call(`/api/games/${created.id}/start`)).status).toBe(200)

  const live = (message: ServerMessage) => (message.type === "snapshot" && message.snapshot.mode === "live" ? message.snapshot : null)
  await sockets[0]!.waitFor((message) => live(message)?.countdown === 0)
  for (const socket of sockets) socket.send({ type: "fire", angle: -Math.PI / 2, power: 0.5 })
  await sockets[0]!.waitFor((message) => live(message)?.projectiles.length === 2)

  await players[1]!.call(`/api/games/${created.id}/leave`)
  await sockets[0]!.waitFor((message) => message.type === "game" && message.game.status === "finished")
  for (const socket of sockets) socket.socket.close()
}, 30_000)

test("unknown game modes are refused", async () => {
  const player = await guest("Nils")
  expect((await player.call("/api/games", { mode: "chess" })).status).toBe(400)
})

test("one player can play against bots in both modes", async () => {
  for (const mode of ["turns", "live"] as const) {
    const player = await guest("Solo")
    const other = await guest("Olle")
    const { id } = (await player.call("/api/games", { mode })).body
    expect((await other.call(`/api/games/${id}/bots`)).status).toBe(403)
    const [, bot] = (await player.call(`/api/games/${id}/bots`)).body.players
    expect(bot).toMatchObject({ bot: true, online: true, seat: 1 })
    expect((await player.call(`/api/games/${id}/bots/${bot.userId}`, undefined, "DELETE")).body.players).toHaveLength(1)
    for (let i = 0; i < 3; i++) expect((await player.call(`/api/games/${id}/bots`)).status).toBe(200)
    expect((await player.call(`/api/games/${id}/bots`)).status).toBe(400)

    const client = connect(player.cookie)
    await client.open
    client.send({ type: "watch", gameId: id })
    await client.waitFor((message) => message.type === "game")
    const started = (await player.call(`/api/games/${id}/start`)).body
    expect(started.status).toBe("playing")

    if (mode === "turns" && started.match.turn.seat === 0) {
      client.send({ type: "begin" })
      client.send({ type: "fire", angle: -Math.PI / 2, power: 0.1 })
    }
    // Nobody but the bots acts from here on.
    const seen = client.messages.length
    const isShot = (message: ServerMessage) => message.type === "event" && message.event.type === "fire" && message.event.weapon !== "hook"
    if (mode === "live") await client.waitFor(isShot, 30_000)
    else await client.waitFor((message) => client.messages.indexOf(message) >= seen && message.type === "snapshot" && message.snapshot.mode === "turns" && message.snapshot.turn.seat !== 0 && message.snapshot.phase === "flying", 60_000)

    // With the only person gone, the match is over.
    expect((await player.call(`/api/games/${id}/leave`)).status).toBe(200)
    const [game] = (await player.call("/api/games", undefined, "GET")).body
    expect(game.status).toBe("finished")
    expect(game.winnerSeat).toBeGreaterThan(0)
    client.socket.close()
  }
}, 120_000)

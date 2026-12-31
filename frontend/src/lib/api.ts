import type { GameDetails, GameMode, GameSummary, Session, User } from "../../../shared/types"

async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.message ?? "Något gick fel")
  return data as T
}

/** A full page load, since Google's sign-in page takes over the window. */
export const googleSignInUrl = () => `/api/auth/google?returnTo=${encodeURIComponent(location.pathname)}`

export const api = {
  me: () => request<Session>("/api/auth/me"),
  logout: () => request<{ ok: true }>("/api/auth/logout", "POST"),
  guest: (name: string) => request<{ user: User }>("/api/auth/guest", "POST", { name }),
  games: () => request<GameSummary[]>("/api/games"),
  create: (mode: GameMode) => request<GameDetails>("/api/games", "POST", { mode }),
  join: (code: string) => request<GameDetails>("/api/games/join", "POST", { code }),
  start: (id: string) => request<GameDetails>(`/api/games/${id}/start`, "POST"),
  addBot: (id: string) => request<GameDetails>(`/api/games/${id}/bots`, "POST"),
  removeBot: (id: string, botId: string) => request<GameDetails>(`/api/games/${id}/bots/${botId}`, "DELETE"),
  leave: (id: string) => request<{ ok: true }>(`/api/games/${id}/leave`, "POST"),
}

import type { GameDetails, GameSummary, User } from "../../../shared/types"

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

export const api = {
  me: () => request<{ user: User | null }>("/api/auth/me"),
  guest: (name: string) => request<{ user: User }>("/api/auth/guest", "POST", { name }),
  games: () => request<GameSummary[]>("/api/games"),
  create: () => request<GameDetails>("/api/games", "POST"),
  join: (code: string) => request<GameDetails>("/api/games/join", "POST", { code }),
  start: (id: string) => request<GameDetails>(`/api/games/${id}/start`, "POST"),
  leave: (id: string) => request<{ ok: true }>(`/api/games/${id}/leave`, "POST"),
}

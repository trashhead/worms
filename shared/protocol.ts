import type { Aim, GameDetails, MatchEvent, Snapshot, Weapon } from "./types"

export type ClientMessage =
  | { type: "watch"; gameId: string }
  | { type: "unwatch" }
  | { type: "begin" }
  | { type: "input"; left: boolean; right: boolean }
  | { type: "jump" }
  | ({ type: "aim" } & Aim)
  | ({ type: "fire"; weapon?: Weapon } & Aim)

export type ServerMessage =
  /** Full state: sent on watch and whenever players, status or the turn changes. */
  | { type: "game"; game: GameDetails; snapshot: Snapshot | null }
  | { type: "snapshot"; gameId: string; snapshot: Snapshot }
  | { type: "event"; gameId: string; event: MatchEvent }
  /** One of your games changed: refresh the list. */
  | { type: "games-changed" }

import type { Crater } from "./terrain"

export type Theme = "summer"
export type Species = "bear" | "bunny" | "frog" | "elephant"

export interface Bear {
  id: number
  seat: number
  name: string
  species: Species
  /** Horizontal centre. */
  x: number
  /** Feet. */
  y: number
  vx: number
  vy: number
  hp: number
  alive: boolean
  facing: 1 | -1
  grounded: boolean
}

export interface Turn {
  number: number
  seat: number
  bearId: number
  /** -1 (hard left) to 1 (hard right). */
  wind: number
}

/** "waiting": the player has not pressed start. "settling": shot fired or time up. */
export type Phase = "waiting" | "aiming" | "flying" | "settling"

export interface MatchState {
  seed: number
  theme: Theme
  craters: Crater[]
  bears: Bear[]
  turn: Turn
  /** Bear id each seat played last, so bears take turns. */
  lastBear: Record<number, number>
  winnerSeat: number | null
  finished: boolean
}

export interface Projectile {
  x: number
  y: number
  vx: number
  vy: number
}

export interface Aim {
  /** Radians, 0 is right, positive is down (canvas coordinates). */
  angle: number
  /** 0 to 1. */
  power: number
}

export interface Explosion {
  x: number
  y: number
  r: number
  hits: { bearId: number; damage: number }[]
}

export type MatchEvent =
  | { type: "explosion"; explosion: Explosion }
  | { type: "splash"; x: number; bearId?: number }
  | { type: "turn-over" }

export type GameStatus = "lobby" | "playing" | "finished"

export interface PlayerInfo {
  userId: string
  name: string
  seat: number
  online: boolean
}

export interface GameSummary {
  id: string
  code: string
  status: GameStatus
  ownerId: string
  players: PlayerInfo[]
  /** Seat whose turn it is, when playing. */
  turnSeat: number | null
  winnerSeat: number | null
  updatedAt: number
}

export interface GameDetails extends GameSummary {
  match: MatchState | null
}

export interface User {
  id: string
  name: string
  /** Signed in with Google, as opposed to a guest. */
  google: boolean
  /** Profile picture from Google. */
  picture: string | null
}

export interface Session {
  user: User | null
  /** Which ways of signing in the server offers. */
  providers: { google: boolean; guest: boolean }
}

/** What changes while a turn is running. */
export interface Snapshot {
  phase: Phase
  secondsLeft: number
  bears: Bear[]
  turn: Turn
  projectile: Projectile | null
  aim: Aim | null
}

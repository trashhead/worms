import type { Crater } from "./terrain"

export type Theme = "summer"
export type Weapon = "rocket" | "grenade" | "hook"
export type CrateKind = "grenade" | "patch"

export interface Crate {
  id: number
  kind: CrateKind
  x: number
  /** Bottom of the box. */
  y: number
  /** Standing on the ground, parachute gone. */
  landed: boolean
  /** Falls behind the floating islands instead of landing on them. */
  behind?: boolean
  /** Set once the crate has moved; an explosion throws it. */
  vx?: number
  vy?: number
}

/** Crates and grenade stock. Optional, since older games were stored without them. */
export interface Loot {
  crates?: Crate[]
  /** Number of crates dropped so far. */
  dropped?: number
  /** Grenades per seat. */
  ammo?: Record<number, number>
}

/** A grappling hook that has left the paw. */
export interface Hook {
  /** The tip. */
  x: number
  y: number
  vx: number
  vy: number
  /** Stuck in something, so the toy is being reeled in. */
  attached: boolean
  /** Ticks since it was thrown, or since it took hold. */
  age: number
}

export type GameMode = "turns" | "live"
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
  hook?: Hook | null
  // Live mode only:
  /** Lives left, counting the current one. */
  lives?: number
  /** Seconds until the toy comes back. */
  respawnIn?: number
  /** Protected just after appearing. */
  shield?: boolean
  /** 0 just fired, 1 ready. */
  reload?: number
  aim?: Aim | null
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

export interface MatchState extends Loot {
  /** Map layout; missing means the first one. */
  map?: number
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

export interface LiveState extends Loot {
  /** Map layout; missing means the first one. */
  map?: number
  seed: number
  theme: Theme
  craters: Crater[]
  bears: Bear[]
  /** Ticks played, not counting countdowns. */
  ticks: number
  winnerSeat: number | null
  finished: boolean
}

export interface Projectile {
  x: number
  y: number
  vx: number
  vy: number
  /** Missing means rocket. */
  weapon?: Weapon
  /** Ticks until a grenade goes off. */
  fuse?: number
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
  | { type: "fire"; weapon: Weapon }
  | { type: "bounce"; x: number; y: number }
  | { type: "pickup"; bearId: number; kind: CrateKind }

export type GameStatus = "lobby" | "playing" | "finished"

export interface PlayerInfo {
  userId: string
  name: string
  seat: number
  online: boolean
  /** Played by the server. */
  bot: boolean
}

export interface GameSummary {
  id: string
  code: string
  status: GameStatus
  mode: GameMode
  ownerId: string
  players: PlayerInfo[]
  /** Seat whose turn it is, when playing. */
  turnSeat: number | null
  winnerSeat: number | null
  updatedAt: number
}

export interface GameDetails extends GameSummary {
  /** MatchState in turn mode, LiveState in live mode. */
  match: MatchState | LiveState | null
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

export type Snapshot = TurnSnapshot | LiveSnapshot

export interface LiveSnapshot {
  mode: "live"
  bears: Bear[]
  projectiles: Projectile[]
  crates: Crate[]
  ammo: Record<number, number>
  waterLevel: number
  wind: number
  /** Seconds left before play (re)starts, 0 while playing. */
  countdown: number
  /** Seconds until the water rises, 0 once it does. */
  floodIn: number
}

/** What changes while a turn is running. */
export interface TurnSnapshot {
  mode: "turns"
  phase: Phase
  secondsLeft: number
  bears: Bear[]
  turn: Turn
  crates: Crate[]
  ammo: Record<number, number>
  projectile: Projectile | null
  aim: Aim | null
}

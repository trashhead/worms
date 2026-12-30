import { TURN_SECONDS } from "../../../shared/constants"
import { Terrain } from "../../../shared/terrain"
import type { Aim, Bear, GameDetails, GameMode, LiveState, MatchEvent, MatchState, Phase, Snapshot } from "../../../shared/types"
import { socket } from "../lib/socket"
import { Renderer } from "./Renderer"

/** The parts of the game state that the React overlay shows. */
export interface HudState {
  mode: GameMode
  /** Whether the controls should be on screen. */
  controls: boolean
  teamHp: Record<number, number>
  wind: number
  // Turn mode
  phase: Phase
  secondsLeft: number
  turnSeat: number | null
  bearName: string
  // Live mode
  lives: Record<number, number>
  countdown: number
  floodIn: number
  /** Seconds until my toy is back, 0 while it is on the map. */
  respawnIn: number
  ready: boolean
}

/** Holds the latest server state for one game and feeds the renderer. */
export class GameClient {
  joined = false
  private renderer: Renderer | null = null
  private seed: number | null = null
  private craterCount = 0
  private terrain: Terrain | null = null
  private state: Snapshot | null = null
  private hud: HudState | null = null
  private listeners = new Set<(hud: HudState) => void>()
  private held = { left: false, right: false }
  private localAim: Aim | null = null
  private lastAimSent = 0
  private mySeat: number | null = null

  get facing(): number {
    return this.controlled?.facing ?? 1
  }

  /** The toy my controls move: my own in live mode, the active one in turn mode. */
  private get controlled(): Bear | undefined {
    const state = this.state
    if (!state) return undefined
    if (state.mode === "turns") return state.bears[state.turn.bearId]
    return this.mySeat === null ? undefined : state.bears[this.mySeat]
  }

  mount(canvas: HTMLCanvasElement): () => void {
    const renderer = new Renderer(canvas, () => ({
      state: this.state,
      focusId: this.controlled?.id ?? null,
      aim: this.localAim,
    }))
    this.renderer = renderer
    if (this.terrain) renderer.setTerrain(this.terrain)
    return () => {
      renderer.destroy()
      this.renderer = null
    }
  }

  onHud(listener: (hud: HudState) => void): () => void {
    this.listeners.add(listener)
    if (this.hud) listener(this.hud)
    return () => this.listeners.delete(listener)
  }

  update(game: GameDetails, running: Snapshot | null, userId: string): void {
    this.mySeat = game.players.find((player) => player.userId === userId)?.seat ?? null
    this.joined ||= this.mySeat !== null
    const match = game.match
    if (!match) return
    // Rebuild when the stored ground has more holes than we have applied, e.g. after reconnecting.
    if (this.seed !== match.seed || match.craters.length > this.craterCount) {
      this.seed = match.seed
      this.craterCount = match.craters.length
      this.terrain = Terrain.generate(match.seed, match.craters)
      this.renderer?.setTerrain(this.terrain)
    }
    if (running) return this.snapshot(running)
    if (game.mode === "turns") {
      const { bears, turn } = match as MatchState
      this.snapshot({ mode: "turns", phase: "waiting", secondsLeft: TURN_SECONDS, bears, turn, projectile: null, aim: null })
    } else {
      const { bears } = match as LiveState
      const water = this.state?.mode === "live" ? this.state.waterLevel : Infinity
      this.snapshot({ mode: "live", bears, projectiles: [], waterLevel: water, wind: 0, countdown: 0, floodIn: 0 })
    }
  }

  snapshot(snapshot: Snapshot): void {
    this.state = snapshot
    const mine = this.controlled
    const active =
      snapshot.mode === "turns"
        ? snapshot.phase === "aiming" && snapshot.turn.seat === this.mySeat
        : !!mine?.alive && snapshot.countdown === 0
    // Held buttons and a half-pulled launcher do not carry over to the next turn or life.
    if (!active) {
      this.localAim = null
      this.held = { left: false, right: false }
    }

    const teamHp: Record<number, number> = {}
    const lives: Record<number, number> = {}
    for (const bear of snapshot.bears) {
      teamHp[bear.seat] = (teamHp[bear.seat] ?? 0) + bear.hp
      lives[bear.seat] = bear.lives ?? 0
    }
    const turns = snapshot.mode === "turns" ? snapshot : null
    const live = snapshot.mode === "live" ? snapshot : null
    const hud: HudState = {
      mode: snapshot.mode,
      // In live mode the controls stay up while waiting to respawn, so thumbs stay put.
      controls: turns ? active : (mine?.lives ?? 0) > 0,
      teamHp,
      wind: turns ? turns.turn.wind : live!.wind,
      phase: turns?.phase ?? "aiming",
      secondsLeft: turns?.secondsLeft ?? 0,
      turnSeat: turns?.turn.seat ?? null,
      bearName: turns ? (turns.bears[turns.turn.bearId]?.name ?? "") : "",
      lives,
      countdown: live?.countdown ?? 0,
      floodIn: live?.floodIn ?? 0,
      respawnIn: live && mine && !mine.alive && (mine.lives ?? 0) > 0 ? (mine.respawnIn ?? 0) : 0,
      ready: !live || (mine?.reload ?? 1) >= 1,
    }
    if (JSON.stringify(hud) === JSON.stringify(this.hud)) return
    this.hud = hud
    for (const listener of this.listeners) listener(hud)
  }

  event(event: MatchEvent): void {
    if (event.type === "explosion") {
      const { explosion } = event
      this.terrain?.carve(explosion)
      this.craterCount++
      this.renderer?.explode(explosion, this.state?.bears ?? [])
    } else if (event.type === "splash") {
      this.renderer?.splash(event.x)
    }
  }

  recenter(): void {
    this.renderer?.recenter()
  }

  begin(): void {
    this.renderer?.recenter()
    socket.send({ type: "begin" })
  }

  walk(side: "left" | "right" | "release", down = false): void {
    const next = side === "release" ? { left: false, right: false } : { ...this.held, [side]: down }
    if (next.left === this.held.left && next.right === this.held.right) return
    this.held = next
    socket.send({ type: "input", ...next })
    this.renderer?.follow()
  }

  jump(): void {
    socket.send({ type: "jump" })
    this.renderer?.follow()
  }

  aim(aim: Aim | null): void {
    this.localAim = aim
    if (!aim || performance.now() - this.lastAimSent < 60) return
    this.lastAimSent = performance.now()
    socket.send({ type: "aim", ...aim })
  }

  fire(aim: Aim): void {
    this.localAim = null
    socket.send({ type: "fire", ...aim })
    this.renderer?.follow()
  }
}

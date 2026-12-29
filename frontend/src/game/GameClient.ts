import type { Aim, Bear, GameDetails, MatchEvent, Phase, Snapshot, Turn } from "../../../shared/types"
import { Terrain } from "../../../shared/terrain"
import { socket } from "../lib/socket"
import { Renderer } from "./Renderer"

/** The parts of the game state that the React overlay shows. */
export interface HudState {
  phase: Phase
  secondsLeft: number
  turn: Turn
  bearName: string
  teamHp: Record<number, number>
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

  get facing(): number {
    return this.activeBear?.facing ?? 1
  }

  private get activeBear(): Bear | undefined {
    return this.state?.bears[this.state.turn.bearId]
  }

  mount(canvas: HTMLCanvasElement): () => void {
    const renderer = new Renderer(canvas, () => ({ state: this.state, aim: this.localAim ?? this.state?.aim ?? null }))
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
    this.joined ||= game.players.some((player) => player.userId === userId)
    const match = game.match
    if (!match) return
    // Rebuild when the stored ground has more holes than we have applied, e.g. after reconnecting.
    if (this.seed !== match.seed || match.craters.length > this.craterCount) {
      this.seed = match.seed
      this.craterCount = match.craters.length
      this.terrain = Terrain.generate(match.seed, match.craters)
      this.renderer?.setTerrain(this.terrain)
    }
    this.snapshot(
      running ?? {
        phase: "waiting",
        secondsLeft: 45,
        bears: match.bears,
        turn: match.turn,
        projectile: null,
        aim: null,
      },
    )
  }

  snapshot(snapshot: Snapshot): void {
    if (snapshot.turn.number !== this.state?.turn.number || snapshot.phase !== "aiming") {
      this.localAim = null
      this.held = { left: false, right: false }
    }
    this.state = snapshot

    const teamHp: Record<number, number> = {}
    for (const bear of snapshot.bears) teamHp[bear.seat] = (teamHp[bear.seat] ?? 0) + bear.hp
    const hud: HudState = {
      phase: snapshot.phase,
      secondsLeft: snapshot.secondsLeft,
      turn: snapshot.turn,
      bearName: snapshot.bears[snapshot.turn.bearId]?.name ?? "",
      teamHp,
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

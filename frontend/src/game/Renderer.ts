import { BEAR_HEIGHT, GRENADES_PER_CRATE, HOOK_RANGE, PATCH_HP, ROCKET_MAX_SPEED, ROCKET_MIN_SPEED, GRAVITY, WATER_LEVEL, WORLD_HEIGHT, WORLD_WIDTH } from "../../../shared/constants"
import type { Terrain } from "../../../shared/terrain"
import type { Aim, Bear, Crate, CrateKind, Explosion, Hook, Projectile, Snapshot, Weapon } from "../../../shared/types"
import { drawCrate, drawPillow } from "./crates"
import { drawSky, drawWater, paintTerrain } from "./scenery"
import { drawLabel, drawToy } from "./toys"

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  age: number
  life: number
  text?: string
}

/** Ground covered by one full step cycle (both legs). */
const STEP_LENGTH = 22

/** Where a toy is drawn, and how far along its walk it is. */
interface Actor {
  x: number
  y: number
  walkedAt: number
  phase: number
  stride: number
}

/** How long the camera stays where the player dragged it. */
const MANUAL_MS = 4000

export class Renderer {
  private readonly ctx: CanvasRenderingContext2D
  private ground: HTMLCanvasElement | null = null
  private camera = { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2, zoom: 1 }
  private manualUntil = 0
  private waterLevel = WATER_LEVEL
  private weapon: Weapon = "rocket"
  private crateHeights = new Map<number, number>()
  private focus: { x: number; y: number; until: number } | null = null
  private actors = new Map<number, Actor>()
  private particles: Particle[] = []
  private pointers = new Map<number, { x: number; y: number }>()
  private frame = 0
  private last = performance.now()
  private readonly observer: ResizeObserver
  private readonly abort = new AbortController()

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly source: () => { state: Snapshot | null; focusId: number | null; aim: Aim | null; weapon: Weapon },
  ) {
    this.ctx = canvas.getContext("2d")!
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(canvas)
    this.resize()
    this.camera.zoom = Math.min(1.8, Math.max(this.minZoom, canvas.clientHeight / 520, 0.9))
    this.listen()
    this.frame = requestAnimationFrame(this.draw)
  }

  destroy(): void {
    cancelAnimationFrame(this.frame)
    this.observer.disconnect()
    this.abort.abort()
  }

  setTerrain(terrain: Terrain): void {
    this.ground = paintTerrain(terrain)
  }

  /** Go back to following the action. */
  follow(): void {
    this.manualUntil = 0
  }

  recenter(): void {
    this.manualUntil = 0
    this.focus = null
  }

  explode({ x, y, r, hits }: Explosion, bears: Bear[]): void {
    const ground = this.ground?.getContext("2d")
    if (ground) {
      ground.save()
      ground.globalCompositeOperation = "source-atop"
      ground.fillStyle = "rgba(60,35,20,0.6)"
      ground.beginPath()
      ground.arc(x, y, r + 7, 0, Math.PI * 2)
      ground.fill()
      ground.globalCompositeOperation = "destination-out"
      ground.fillStyle = "black"
      ground.beginPath()
      ground.arc(x, y, r, 0, Math.PI * 2)
      ground.fill()
      ground.restore()
    }
    // Stuffing everywhere.
    this.burst(x, y, 50, ["#ffffff", "#fff4d6", "#ffc857", "#f4772e"], 6, 700)
    for (const hit of hits) {
      const bear = bears[hit.bearId]
      if (!bear) continue
      this.particles.push({ x: bear.x, y: bear.y - BEAR_HEIGHT - 20, vx: 0, vy: -0.6, size: 16, color: "#c81e28", age: 0, life: 1400, text: `-${hit.damage}` })
    }
    this.focus = { x, y, until: performance.now() + 1200 }
  }

  pickup(bear: Bear | undefined, kind: CrateKind): void {
    if (!bear) return
    const text = kind === "patch" ? `+${PATCH_HP} hp` : `+${GRENADES_PER_CRATE} kuddgranater`
    this.particles.push({ x: bear.x, y: bear.y - BEAR_HEIGHT - 24, vx: 0, vy: -0.5, size: 14, color: kind === "patch" ? "#2f8f2f" : "#1f4f82", age: 0, life: 1600, text })
    this.burst(bear.x, bear.y - BEAR_HEIGHT / 2, 14, ["#ffffff", "#ffd84d"], 3, 500)
  }

  splash(x: number): void {
    this.burst(x, this.waterLevel, 30, ["#e8f7ff", "#8fd0f5", "#409cdc"], 5, 800)
    this.focus = { x, y: this.waterLevel, until: performance.now() + 900 }
  }

  private burst(x: number, y: number, count: number, colors: string[], speed: number, life: number) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2
      const velocity = Math.random() * speed
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity - 2,
        size: 2 + Math.random() * 6,
        color: colors[Math.floor(Math.random() * colors.length)]!,
        age: 0,
        life: life * (0.5 + Math.random()),
      })
    }
  }

  private get minZoom(): number {
    return Math.max(0.25, Math.min(this.canvas.clientWidth / WORLD_WIDTH, this.canvas.clientHeight / WORLD_HEIGHT))
  }

  private resize(): void {
    const ratio = Math.min(devicePixelRatio, 2)
    this.canvas.width = this.canvas.clientWidth * ratio
    this.canvas.height = this.canvas.clientHeight * ratio
  }

  /** Drag to look around, pinch or scroll to zoom. */
  private listen(): void {
    const { signal } = this.abort
    const zoomBy = (factor: number) => {
      this.camera.zoom = Math.min(3, Math.max(this.minZoom, this.camera.zoom * factor))
    }
    this.canvas.addEventListener("pointerdown", (event) => {
      this.canvas.setPointerCapture(event.pointerId)
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    }, { signal })
    this.canvas.addEventListener("pointermove", (event) => {
      const previous = this.pointers.get(event.pointerId)
      if (!previous) return
      const next = { x: event.clientX, y: event.clientY }
      const other = [...this.pointers].find(([id]) => id !== event.pointerId)?.[1]
      if (other) {
        const before = Math.hypot(previous.x - other.x, previous.y - other.y)
        if (before > 0) zoomBy(Math.hypot(next.x - other.x, next.y - other.y) / before)
      } else {
        this.camera.x -= (next.x - previous.x) / this.camera.zoom
        this.camera.y -= (next.y - previous.y) / this.camera.zoom
      }
      this.manualUntil = performance.now() + MANUAL_MS
      this.pointers.set(event.pointerId, next)
    }, { signal })
    for (const type of ["pointerup", "pointercancel"] as const) {
      this.canvas.addEventListener(type, (event) => this.pointers.delete(event.pointerId), { signal })
    }
    this.canvas.addEventListener("wheel", (event) => {
      event.preventDefault()
      zoomBy(event.deltaY < 0 ? 1.1 : 0.9)
    }, { signal, passive: false })
  }

  private draw = (time: number): void => {
    this.frame = requestAnimationFrame(this.draw)
    const elapsed = Math.max(0, Math.min(50, time - this.last))
    this.last = time
    const { ctx, camera } = this
    const { state, focusId, aim, weapon } = this.source()
    this.weapon = weapon
    const water = state?.mode === "live" && Number.isFinite(state.waterLevel) ? state.waterLevel : WATER_LEVEL
    this.waterLevel = water
    const ratio = this.canvas.width / (this.canvas.clientWidth || 1)
    const width = this.canvas.clientWidth
    const height = this.canvas.clientHeight

    // Ease toys towards the latest server position so 30 Hz updates look smooth.
    const ease = 1 - Math.pow(0.001, elapsed / 130)
    for (const bear of state?.bears ?? []) {
      const at = this.actors.get(bear.id) ?? { x: bear.x, y: bear.y, walkedAt: 0, phase: 0, stride: 0 }
      if (Math.abs(bear.x - at.x) > 0.3 && bear.grounded) at.walkedAt = time
      const moved = (bear.x - at.x) * ease
      at.x += moved
      at.y += (bear.y - at.y) * ease
      // A respawn is a jump across the map, not something to glide through.
      if (Math.hypot(bear.x - at.x, bear.y - at.y) > 90) Object.assign(at, { x: bear.x, y: bear.y })
      // Legs advance with distance, so the feet keep pace with the ground.
      if (bear.grounded) at.phase += (Math.abs(moved) / STEP_LENGTH) * Math.PI * 2
      const walking = bear.grounded && time - at.walkedAt < 120
      at.stride += ((walking ? 1 : 0) - at.stride) * Math.min(1, elapsed / 80)
      this.actors.set(bear.id, at)
    }

    this.moveCamera(state, focusId, width, height, ease)

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    drawSky(ctx, width, height, camera.x, time)
    ctx.translate(width / 2, height / 2)
    ctx.scale(camera.zoom, camera.zoom)
    ctx.translate(-camera.x, -camera.y)

    // Crates falling past the islands go behind them.
    const behind = (crate: Crate) => !!crate.behind && !crate.landed
    this.drawCrates(state?.crates.filter(behind) ?? [], time, ease)
    if (this.ground) ctx.drawImage(this.ground, 0, 0)

    if (state) {
      this.drawCrates(state.crates.filter((crate) => !behind(crate)), time, ease)
      for (const bear of state.bears) {
        if (!bear.alive) continue
        const at = this.actors.get(bear.id)!
        const turns = state.mode === "turns" ? state : null
        const marked = bear.id === (turns ? turns.turn.bearId : focusId)
        if (bear.hook) this.drawHook(at, bear.hook)
        drawToy(ctx, bear, at.x, at.y, time, { phase: at.phase, stride: at.stride, airborne: !bear.grounded })
        drawLabel(ctx, bear, at.x, at.y, marked || camera.zoom > 1.1)
        if (bear.shield) this.drawShield(at.x, at.y, time)
        if (marked && turns?.phase !== "flying") this.drawMarker(bear, at, time)

        // My own launcher follows my finger; others show what the server last heard.
        if (turns) {
          if (marked && turns.phase === "aiming") this.drawLauncher(at.x, at.y - BEAR_HEIGHT / 2, aim ?? turns.aim, bear.facing)
        } else {
          const shown = bear.id === focusId ? aim : (bear.aim ?? null)
          if (bear.id === focusId || shown) this.drawLauncher(at.x, at.y - BEAR_HEIGHT / 2, shown, bear.facing)
          if (bear.id === focusId) this.drawReload(at.x, at.y, bear.reload ?? 1)
        }
      }
      const flying = state.mode === "live" ? state.projectiles : state.projectile ? [state.projectile] : []
      for (const body of flying) {
        if (body.weapon === "grenade") this.drawGrenade(body, time)
        else this.drawRocket(body)
      }
    }

    drawWater(ctx, time, water)
    this.drawParticles(elapsed)
  }

  private drawCrates(crates: Crate[], time: number, ease: number) {
    for (const crate of crates) {
      // Eased like the toys, so the slow fall does not stutter.
      const y = this.crateHeights.get(crate.id) ?? crate.y
      const next = y + (crate.y - y) * ease
      this.crateHeights.set(crate.id, next)
      drawCrate(this.ctx, crate, next, time)
    }
  }

  private drawMarker(bear: Bear, at: { x: number; y: number }, time: number) {
    const ctx = this.ctx
    const top = at.y - BEAR_HEIGHT - (bear.species === "bunny" ? 49 : 41) + Math.sin(time / 200) * 3
    ctx.fillStyle = "white"
    ctx.strokeStyle = "#2b1d14"
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(at.x - 6, top - 8)
    ctx.lineTo(at.x + 6, top - 8)
    ctx.lineTo(at.x, top)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }

  /** A soap bubble around a toy that cannot be hurt yet. */
  private drawShield(x: number, y: number, time: number) {
    const ctx = this.ctx
    ctx.beginPath()
    ctx.arc(x, y - BEAR_HEIGHT / 2 - 4, 24 + Math.sin(time / 120), 0, Math.PI * 2)
    ctx.fillStyle = "rgba(190,230,255,0.3)"
    ctx.fill()
    ctx.strokeStyle = "rgba(255,255,255,0.9)"
    ctx.lineWidth = 2
    ctx.stroke()
  }

  private drawReload(x: number, y: number, reload: number) {
    if (reload >= 1) return
    const ctx = this.ctx
    ctx.fillStyle = "rgba(0,0,0,0.45)"
    ctx.fillRect(x - 12, y + 4, 24, 4)
    ctx.fillStyle = "#ffc857"
    ctx.fillRect(x - 11, y + 5, 22 * reload, 2)
  }

  private moveCamera(state: Snapshot | null, focusId: number | null, width: number, height: number, ease: number) {
    const now = performance.now()
    const camera = this.camera
    if (now > this.manualUntil && state) {
      const effect = this.focus && now < this.focus.until ? this.focus : null
      // Live mode stays on my toy; once I am out it watches whoever is left.
      const own = focusId === null ? undefined : state.bears[focusId]
      const target =
        state.mode === "turns"
          ? (state.projectile ?? effect ?? state.bears[state.turn.bearId])
          : own?.alive ? own : (effect ?? state.bears.find((bear) => bear.alive) ?? own)
      if (target) {
        camera.x += (target.x - camera.x) * ease
        camera.y += (target.y - 30 - camera.y) * ease
      }
    }
    const halfWidth = width / 2 / camera.zoom
    const halfHeight = height / 2 / camera.zoom
    const clamp = (value: number, min: number, max: number) => (min > max ? (min + max) / 2 : Math.min(max, Math.max(min, value)))
    camera.x = clamp(camera.x, halfWidth - 100, WORLD_WIDTH - halfWidth + 100)
    camera.y = clamp(camera.y, halfHeight - 400, WORLD_HEIGHT - halfHeight)
  }

  private drawLauncher(x: number, y: number, aim: Aim | null, facing: number) {
    const ctx = this.ctx
    const angle = aim?.angle ?? (facing > 0 ? -0.4 : Math.PI + 0.4)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    // Only my own launcher shows the chosen weapon; the others keep the tube.
    if (aim && this.weapon === "grenade") drawPillow(ctx, 13, 0, 6, 0)
    else if (aim && this.weapon === "hook") {
      ctx.strokeStyle = "#4a5568"
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.moveTo(6, 0)
      ctx.lineTo(15, 0)
      ctx.arc(15, -3.5, 3.5, Math.PI / 2, -Math.PI / 2, true)
      ctx.stroke()
    } else {
      ctx.fillStyle = "#4d6b3c"
      ctx.fillRect(-6, -3.5, 24, 7)
      ctx.fillStyle = "#2f4424"
      ctx.fillRect(15, -4.5, 4, 9)
    }
    ctx.restore()
    if (!aim) return

    // The hook flies straight, so show the line and how far it reaches.
    if (this.weapon === "hook") {
      ctx.save()
      ctx.strokeStyle = "rgba(255,255,255,0.9)"
      ctx.lineWidth = 2
      ctx.setLineDash([6, 8])
      ctx.beginPath()
      ctx.moveTo(x + Math.cos(aim.angle) * 22, y + Math.sin(aim.angle) * 22)
      ctx.lineTo(x + Math.cos(aim.angle) * HOOK_RANGE, y + Math.sin(aim.angle) * HOOK_RANGE)
      ctx.stroke()
      ctx.restore()
      return
    }

    // Short preview of the arc: enough to judge direction and power, not where it lands.
    const speed = ROCKET_MIN_SPEED + aim.power * (ROCKET_MAX_SPEED - ROCKET_MIN_SPEED)
    const vx = Math.cos(aim.angle) * speed
    const vy = Math.sin(aim.angle) * speed
    ctx.fillStyle = `hsl(${55 - aim.power * 55} 95% 50%)`
    ctx.strokeStyle = "white"
    ctx.lineWidth = 1
    for (let t = 2; t <= 14; t += 2) {
      ctx.beginPath()
      ctx.arc(x + vx * t, y + vy * t + (GRAVITY * t * t) / 2, 3.5 - t * 0.12, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
  }

  private drawHook(at: { x: number; y: number }, hook: Hook) {
    const ctx = this.ctx
    ctx.strokeStyle = "#6b4a2f"
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(at.x, at.y - BEAR_HEIGHT / 2)
    ctx.lineTo(hook.x, hook.y)
    ctx.stroke()
    ctx.strokeStyle = "#4a5568"
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(hook.x, hook.y, 4, 0, Math.PI * 1.5)
    ctx.stroke()
  }

  private drawGrenade({ x, y, vx, fuse = 0 }: Projectile, time: number) {
    drawPillow(this.ctx, x, y - 4, 7, (x + vx) / 14)
    // The seconds left on the fuse, blinking at the end.
    const left = Math.ceil(fuse / 60)
    if (left <= 1 && Math.floor(time / 100) % 2) return
    const ctx = this.ctx
    ctx.font = "900 12px system-ui, sans-serif"
    ctx.textAlign = "center"
    ctx.lineWidth = 3
    ctx.strokeStyle = "white"
    ctx.strokeText(String(left), x, y - 16)
    ctx.fillStyle = "#c81e28"
    ctx.fillText(String(left), x, y - 16)
  }

  private drawRocket({ x, y, vx, vy }: { x: number; y: number; vx: number; vy: number }) {
    const ctx = this.ctx
    this.particles.push({ x, y, vx: (Math.random() - 0.5) * 0.4, vy: (Math.random() - 0.5) * 0.4, size: 4, color: "rgba(240,240,240,0.8)", age: 0, life: 450 })
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(Math.atan2(vy, vx))
    ctx.fillStyle = "#e5484d"
    ctx.beginPath()
    ctx.moveTo(9, 0)
    ctx.lineTo(2, -4)
    ctx.lineTo(-8, -4)
    ctx.lineTo(-8, 4)
    ctx.lineTo(2, 4)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = "#ffc857"
    ctx.fillRect(-12, -2.5, 4, 5)
    ctx.restore()
  }

  private drawParticles(elapsed: number) {
    const ctx = this.ctx
    const step = elapsed / 16.7
    this.particles = this.particles.filter((particle) => (particle.age += elapsed) < particle.life)
    for (const particle of this.particles) {
      particle.x += particle.vx * step
      particle.y += particle.vy * step
      ctx.globalAlpha = 1 - particle.age / particle.life
      if (particle.text) {
        ctx.font = `900 ${particle.size}px system-ui, sans-serif`
        ctx.textAlign = "center"
        ctx.lineWidth = 4
        ctx.strokeStyle = "white"
        ctx.strokeText(particle.text, particle.x, particle.y)
        ctx.fillStyle = particle.color
        ctx.fillText(particle.text, particle.x, particle.y)
        continue
      }
      particle.vy += 0.08 * step
      ctx.fillStyle = particle.color
      ctx.beginPath()
      ctx.arc(particle.x, particle.y, particle.size / 2, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }
}

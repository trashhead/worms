import { CRATE_SIZE } from "../../../shared/constants"
import type { Crate } from "../../../shared/types"

/** A box hanging under a parachute until it lands. (x, y) is the middle of its bottom edge. */
export function drawCrate(ctx: CanvasRenderingContext2D, crate: Crate, y: number, time: number) {
  const half = CRATE_SIZE / 2
  ctx.save()
  ctx.translate(crate.x, y)

  // The parachute folds while the crate is flying upwards.
  if (!crate.landed && (crate.vy ?? 0) >= 0) {
    ctx.rotate(Math.sin(time / 400 + crate.id) * 0.08)
    const top = -CRATE_SIZE - 26
    ctx.strokeStyle = "rgba(43,29,20,0.7)"
    ctx.lineWidth = 1
    ctx.beginPath()
    for (const side of [-22, -8, 8, 22]) {
      ctx.moveTo(side, top)
      ctx.lineTo(Math.sign(side) * half, -CRATE_SIZE)
    }
    ctx.stroke()
    // Striped canopy.
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? "#ffffff" : "#ff8fb1"
      ctx.beginPath()
      ctx.moveTo(0, top)
      ctx.arc(0, top, 23, Math.PI + (i * Math.PI) / 4, Math.PI + ((i + 1) * Math.PI) / 4)
      ctx.fill()
    }
    ctx.beginPath()
    ctx.arc(0, top, 23, Math.PI, 0)
    ctx.closePath()
    ctx.stroke()
  }

  const patch = crate.kind === "patch"
  ctx.fillStyle = patch ? "#f7f3ea" : "#c8975a"
  ctx.strokeStyle = "#5d3d22"
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.roundRect(-half, -CRATE_SIZE, CRATE_SIZE, CRATE_SIZE, 3)
  ctx.fill()
  ctx.stroke()
  if (patch) {
    ctx.fillStyle = "#e5484d"
    ctx.fillRect(-2, -CRATE_SIZE + 3, 4, CRATE_SIZE - 6)
    ctx.fillRect(-half + 3, -half - 2, CRATE_SIZE - 6, 4)
  } else {
    drawPillow(ctx, 0, -half, 6, 0)
  }
  ctx.restore()
}

/** The pillow grenade: a plump little cushion with a button. */
export function drawPillow(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, angle: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.fillStyle = "#8ec5ff"
  ctx.strokeStyle = "#1f4f82"
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(-size, -size)
  ctx.quadraticCurveTo(0, -size * 0.55, size, -size)
  ctx.quadraticCurveTo(size * 0.55, 0, size, size)
  ctx.quadraticCurveTo(0, size * 0.55, -size, size)
  ctx.quadraticCurveTo(-size * 0.55, 0, -size, -size)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = "#1f4f82"
  ctx.beginPath()
  ctx.arc(0, 0, size * 0.18, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

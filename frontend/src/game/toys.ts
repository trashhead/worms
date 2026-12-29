import { BEAR_HEIGHT, MAX_HP, TEAM_COLORS } from "../../../shared/constants"
import type { Bear, Species } from "../../../shared/types"

/** shade is used for the limbs on the far side. */
const FUR: Record<Species, { body: string; soft: string; shade: string }> = {
  bear: { body: "#c08450", soft: "#f0cfa5", shade: "#9a6438" },
  bunny: { body: "#e9e4f0", soft: "#f6b8c8", shade: "#c3bbd0" },
  frog: { body: "#77c159", soft: "#d8efb0", shade: "#579a3d" },
  elephant: { body: "#9fb4cc", soft: "#f3c5cf", shade: "#7a90aa" },
}

/** How far the body sits above the ground, which is what leaves the legs visible. */
const LEG_LENGTH = 5

const INK = "#2b1d14"

function blob(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string, outline = true, tilt = 0) {
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, tilt, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
  if (!outline) return
  ctx.lineWidth = 1
  ctx.strokeStyle = "rgba(43,29,20,0.55)"
  ctx.stroke()
}

export interface Pose {
  /** Position in the step cycle, in radians. */
  phase: number
  /** 0 standing still, 1 in full stride. */
  stride: number
  airborne: boolean
}

/** A leg from hip to foot. The second half of the cycle is the other leg. */
function leg(ctx: CanvasRenderingContext2D, hipX: number, pose: Pose, phase: number, color: string, lifted: number) {
  const swing = pose.airborne ? Math.sign(hipX) * 2 : Math.sin(phase) * 6.5 * pose.stride
  // The foot lifts while it travels forward and stays down while it pushes back.
  const lift = pose.airborne ? 3 : Math.max(0, Math.cos(phase)) * 3.5 * pose.stride
  const footX = hipX + swing
  const footY = -2.5 - lift
  ctx.lineCap = "round"
  for (const [width, style] of [[6, "rgba(43,29,20,0.55)"], [4.5, color]] as const) {
    ctx.lineWidth = width
    ctx.strokeStyle = style
    ctx.beginPath()
    ctx.moveTo(hipX * 0.7, -6 - lifted)
    ctx.lineTo(footX, footY)
    ctx.stroke()
  }
  blob(ctx, footX + 1, footY + 0.5, 4.2, 2.6, color)
}

/** Draws one soft toy with its feet at (x, y). */
export function drawToy(ctx: CanvasRenderingContext2D, bear: Bear, x: number, y: number, time: number, pose: Pose) {
  const { body, soft, shade } = FUR[bear.species]
  const team = TEAM_COLORS[bear.seat]!
  // Highest when the legs pass each other. Standing toys just breathe.
  const bounce = Math.abs(Math.cos(pose.phase)) * 1.8 * pose.stride
  const bob = bounce + Math.sin(time / 500 + bear.id) * 0.5 * (1 - pose.stride)
  const armSwing = pose.airborne ? -0.9 : Math.sin(pose.phase) * 0.7 * pose.stride

  ctx.save()
  ctx.translate(x, y)
  ctx.scale(bear.facing, 1)

  /** An arm hanging from the shoulder, swung by the given angle. */
  const arm = (shoulderX: number, angle: number, color: string) =>
    blob(ctx, shoulderX + Math.sin(angle) * 4, -11.5 + Math.cos(angle) * 3, 2.6, 4.2, color, true, -angle)
  const lifted = bob + LEG_LENGTH

  // Far arm and leg first so the body covers them.
  ctx.save()
  ctx.translate(0, -lifted)
  arm(-6, -armSwing, shade)
  ctx.restore()
  leg(ctx, -3.5, pose, pose.phase + Math.PI, shade, lifted)
  leg(ctx, 3.5, pose, pose.phase, body, lifted)
  ctx.translate(0, -lifted)
  blob(ctx, 0, -9, 7.5, 6.5, body)
  blob(ctx, 1, -8, 4.5, 4, soft, false)

  if (bear.species === "bear") {
    for (const side of [-7, 7]) {
      blob(ctx, side, -27, 4, 4, body)
      blob(ctx, side, -27, 2, 2, soft, false)
    }
  } else if (bear.species === "bunny") {
    for (const side of [-4, 4]) {
      blob(ctx, side, -32, 3, 9, body, true, side / 30)
      blob(ctx, side, -32, 1.4, 6, soft, false, side / 30)
    }
  } else if (bear.species === "frog") {
    blob(ctx, -5, -27, 4, 4, body)
    blob(ctx, 5, -27, 4, 4, body)
  } else {
    blob(ctx, -10, -21, 6, 7.5, body)
    blob(ctx, -10, -21, 3.5, 5, soft, false)
  }

  blob(ctx, 0, -20, 9.5, 8.5, body)

  // Scarf in the team colour.
  ctx.fillStyle = team
  ctx.beginPath()
  ctx.roundRect(-7, -14, 14, 4, 2)
  ctx.roundRect(-7, -13, 4, 8, 2)
  ctx.fill()

  // Near arm, in front of the body.
  arm(5, armSwing, body)

  const eyeY = bear.species === "frog" ? -27 : -21
  blob(ctx, -1, eyeY, 1.7, 1.7, INK, false)
  blob(ctx, 6, eyeY, 1.7, 1.7, INK, false)

  ctx.strokeStyle = INK
  ctx.lineWidth = 1
  ctx.lineCap = "round"
  if (bear.species === "frog") {
    ctx.beginPath()
    ctx.arc(2, -21, 5, 0.3, Math.PI - 0.3)
    ctx.stroke()
  } else if (bear.species === "elephant") {
    ctx.strokeStyle = body
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(5, -18)
    ctx.quadraticCurveTo(13, -16, 12, -9)
    ctx.stroke()
  } else {
    blob(ctx, 3.5, -16.5, 4.5, 3.3, soft, false)
    blob(ctx, 4, -17.5, 1.8, 1.4, INK, false)
  }
  ctx.restore()
}

export function drawLabel(ctx: CanvasRenderingContext2D, bear: Bear, x: number, y: number, showName: boolean) {
  const top = y - BEAR_HEIGHT - LEG_LENGTH - (bear.species === "bunny" ? 24 : 16)
  ctx.fillStyle = "rgba(0,0,0,0.55)"
  ctx.fillRect(x - 13, top, 26, 5)
  ctx.fillStyle = TEAM_COLORS[bear.seat]!
  ctx.fillRect(x - 12, top + 1, (24 * bear.hp) / MAX_HP, 3)
  if (!showName) return
  ctx.font = "bold 10px system-ui, sans-serif"
  ctx.textAlign = "center"
  ctx.lineWidth = 3
  ctx.strokeStyle = "white"
  ctx.strokeText(bear.name, x, top - 3)
  ctx.fillStyle = INK
  ctx.fillText(bear.name, x, top - 3)
}

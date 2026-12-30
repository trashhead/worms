import { WATER_LEVEL, WORLD_HEIGHT, WORLD_WIDTH } from "../../../shared/constants"
import { createRandom } from "../../../shared/random"
import type { Terrain } from "../../../shared/terrain"

/** Looks of the summer map. New seasons get their own version of these. */
export function drawSky(ctx: CanvasRenderingContext2D, width: number, height: number, cameraX: number, time: number) {
  const sky = ctx.createLinearGradient(0, 0, 0, height)
  sky.addColorStop(0, "#5cb3f0")
  sky.addColorStop(1, "#dff4ff")
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, height)

  ctx.fillStyle = "#fff3a8"
  ctx.beginPath()
  ctx.arc(width * 0.82, height * 0.2, 34, 0, Math.PI * 2)
  ctx.fill()

  const random = createRandom(7)
  ctx.fillStyle = "rgba(255,255,255,0.85)"
  for (let i = 0; i < 6; i++) {
    const span = width + 300
    const x = ((((random() * span + time * (0.004 + random() * 0.006) - cameraX * 0.1) % span) + span) % span) - 150
    const y = height * (0.08 + random() * 0.3)
    ctx.beginPath()
    for (const [dx, dy, r] of [[0, 0, 22], [24, -10, 28], [52, 0, 20], [26, 8, 24]] as const) {
      ctx.moveTo(x + dx + r, y + dy)
      ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2)
    }
    ctx.fill()
  }

  for (const [color, base, amplitude, parallax] of [["#b4dfa0", 0.68, 40, 0.2], ["#8fcb7c", 0.78, 30, 0.35]] as const) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, height)
    for (let x = 0; x <= width + 20; x += 20) {
      const wx = x + cameraX * parallax
      ctx.lineTo(x, height * base + Math.sin(wx / 130) * amplitude + Math.sin(wx / 47) * amplitude * 0.3)
    }
    ctx.lineTo(width, height)
    ctx.fill()
  }
}

/** Paints the ground once: grass on every upward surface, layered soil below. */
export function paintTerrain(terrain: Terrain): HTMLCanvasElement {
  const canvas = document.createElement("canvas")
  canvas.width = terrain.width
  canvas.height = terrain.height
  const ctx = canvas.getContext("2d")!
  const image = ctx.createImageData(terrain.width, terrain.height)
  const random = createRandom(99)

  for (let x = 0; x < terrain.width; x++) {
    let depth = 0
    for (let y = 0; y < terrain.height; y++) {
      const index = y * terrain.width + x
      if (!terrain.mask[index]) {
        depth = 0
        continue
      }
      depth++
      let color: readonly [number, number, number]
      if (depth <= 3) color = [126, 204, 72]
      else if (depth <= 9 + ((x * 7) % 5)) color = [84, 164, 56]
      else color = Math.floor((y + Math.sin(x / 40) * 8) / 22) % 2 ? [160, 108, 66] : [148, 98, 60]
      const grain = (random() - 0.5) * 16
      image.data[index * 4] = color[0] + grain
      image.data[index * 4 + 1] = color[1] + grain
      image.data[index * 4 + 2] = color[2] + grain
      image.data[index * 4 + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)

  // A few flowers on the grass.
  for (let x = 20; x < terrain.width - 20; x += 23 + Math.floor(random() * 40)) {
    for (let y = 100; y < WATER_LEVEL - 20; y++) {
      if (!terrain.isSolid(x, y)) continue
      ctx.fillStyle = "#3f8f2f"
      ctx.fillRect(x - 0.75, y - 5, 1.5, 6)
      ctx.fillStyle = ["#ffffff", "#ffd84d", "#ff8fb1"][Math.floor(random() * 3)]!
      ctx.beginPath()
      ctx.arc(x, y - 5, 2.4, 0, Math.PI * 2)
      ctx.fill()
      break
    }
  }
  return canvas
}

export function drawWater(ctx: CanvasRenderingContext2D, time: number, level = WATER_LEVEL) {
  for (const [offset, color] of [[0, "rgba(64,156,220,0.75)"], [9, "rgba(36,116,190,0.9)"]] as const) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(-2000, WORLD_HEIGHT + 1500)
    for (let x = -2000; x <= WORLD_WIDTH + 2000; x += 24) {
      ctx.lineTo(x, level + offset + Math.sin(x / 55 + time / 450 + offset) * 4)
    }
    ctx.lineTo(WORLD_WIDTH + 2000, WORLD_HEIGHT + 1500)
    ctx.fill()
  }
}

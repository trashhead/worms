import { WATER_LEVEL, WORLD_HEIGHT, WORLD_WIDTH } from "./constants"
import { createRandom } from "./random"

export interface Crater {
  x: number
  y: number
  r: number
}

/** The layout new matches get. Stored with the match, so ongoing ones keep their ground. */
export const MAP_LAYOUT = 2

/** Mask value of floating islands, where they are not part of a hill. */
const ISLAND = 2

/**
 * Destructible ground as a one-byte-per-pixel mask.
 *
 * Server and client both build it from (seed, craters, layout), so only those are stored and sent.
 * Generation sticks to + - * / because Math.sin and friends may differ between engines.
 */
export class Terrain {
  readonly width = WORLD_WIDTH
  readonly height = WORLD_HEIGHT
  readonly mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT)

  static generate(seed: number, craters: Crater[] = [], layout = MAP_LAYOUT): Terrain {
    const terrain = new Terrain()
    const random = createRandom(seed)

    const hills = valueNoise(random, 420)
    const bumps = valueNoise(random, 140)
    const pebbles = valueNoise(random, 37)

    for (let x = 0; x < terrain.width; x++) {
      // Slope down into the sea at both ends.
      const edge = Math.min(1, Math.min(x, terrain.width - 1 - x) / 160)
      const surface = 590 + (hills(x) - 0.5) * 420 + (bumps(x) - 0.5) * 130 + (pebbles(x) - 0.5) * 18
      const top = Math.round(WATER_LEVEL + 30 - (WATER_LEVEL + 30 - surface) * edge)
      for (let y = Math.max(0, top); y < terrain.height; y++) terrain.mask[y * terrain.width + x] = 1
    }

    // Floating islands.
    if (layout >= 2) terrain.spreadIslands(random)
    else terrain.scatterIslands(random)

    // Caves.
    const caves = 4 + Math.floor(random() * 5)
    for (let i = 0; i < caves; i++) {
      terrain.carve({
        x: Math.round(150 + random() * (terrain.width - 300)),
        y: Math.round(620 + random() * 180),
        r: Math.round(18 + random() * 34),
      })
    }

    for (const crater of craters) terrain.carve(crater)
    return terrain
  }

  isSolid(x: number, y: number): boolean {
    const px = Math.floor(x)
    const py = Math.floor(y)
    if (px < 0 || px >= this.width || py < 0 || py >= this.height) return false
    return this.mask[py * this.width + px] !== 0
  }

  /** Solid, and not just a floating island. */
  isGround(x: number, y: number): boolean {
    return this.isSolid(x, y) && this.mask[Math.floor(y) * this.width + Math.floor(x)] !== ISLAND
  }

  carve({ x, y, r }: Crater): void {
    this.forEllipse(x, y, r, r, (index) => (this.mask[index] = 0))
  }

  /** The first layout: a few islands wherever they happen to end up. */
  private scatterIslands(random: () => number): void {
    const islands = 2 + Math.floor(random() * 3)
    for (let i = 0; i < islands; i++) {
      const cx = Math.round(200 + random() * (this.width - 400))
      const cy = Math.round(220 + random() * 170)
      const rx = Math.round(60 + random() * 90)
      const ry = Math.round(18 + random() * 22)
      this.fillIsland(cx, cy, rx, ry)
    }
  }

  /** One island in each stretch of the map, so there is a way across with the hook. */
  private spreadIslands(random: () => number): void {
    const count = 6
    const stretch = (this.width - 240) / count
    for (let i = 0; i < count; i++) {
      const cx = Math.round(120 + stretch * (i + 0.3 + random() * 0.4))
      // Every other one higher up.
      const cy = Math.round((i % 2 ? 240 : 330) + random() * 70)
      const rx = Math.round(50 + random() * 55)
      const ry = Math.round(18 + random() * 20)
      this.fillIsland(cx, cy, rx, ry)
    }
  }

  private fillIsland(cx: number, cy: number, rx: number, ry: number): void {
    // Flat-ish top, rounder underside.
    this.forEllipse(cx, cy, rx, ry, (index, _dx, dy) => {
      if (dy >= -ry * 0.45) this.mask[index] ||= ISLAND
    })
  }

  private forEllipse(cx: number, cy: number, rx: number, ry: number, visit: (index: number, dx: number, dy: number) => void) {
    for (let y = Math.max(0, cy - ry); y <= Math.min(this.height - 1, cy + ry); y++) {
      for (let x = Math.max(0, cx - rx); x <= Math.min(this.width - 1, cx + rx); x++) {
        const dx = x - cx
        const dy = y - cy
        if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1) visit(y * this.width + x, dx, dy)
      }
    }
  }
}

function valueNoise(random: () => number, spacing: number): (x: number) => number {
  const points = Array.from({ length: Math.ceil(WORLD_WIDTH / spacing) + 2 }, () => random())
  return (x) => {
    const index = Math.floor(x / spacing)
    const t = x / spacing - index
    const smooth = t * t * (3 - 2 * t)
    return points[index]! + (points[index + 1]! - points[index]!) * smooth
  }
}

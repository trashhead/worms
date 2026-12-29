// Renders the app icons from one drawing. Run with: bun run icons
import { writeFileSync } from "node:fs"
import sharp from "sharp"

const bear = `
  <circle cx="150" cy="160" r="62" fill="#b97a45"/><circle cx="362" cy="160" r="62" fill="#b97a45"/>
  <circle cx="150" cy="160" r="30" fill="#eab98a"/><circle cx="362" cy="160" r="30" fill="#eab98a"/>
  <circle cx="256" cy="272" r="156" fill="#c98a52"/>
  <ellipse cx="256" cy="330" rx="82" ry="64" fill="#f0cfa5"/>
  <circle cx="196" cy="246" r="20" fill="#2b1d14"/><circle cx="316" cy="246" r="20" fill="#2b1d14"/>
  <circle cx="203" cy="239" r="6" fill="#fff"/><circle cx="323" cy="239" r="6" fill="#fff"/>
  <ellipse cx="256" cy="304" rx="30" ry="20" fill="#2b1d14"/>
  <path d="M256 322v26m0 0q-20 22-40 6m40-6q20 22 40 6" stroke="#2b1d14" stroke-width="9" fill="none" stroke-linecap="round"/>
  <path d="M256 118v40m-18-28 36 16m-36 0 36-16" stroke="#8a562c" stroke-width="7" stroke-linecap="round"/>`

const icon = (scale: number, radius: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
    <rect width="512" height="512" rx="${radius}" fill="#8fd0f5"/>
    <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${bear}</g>
  </svg>`

const out = "frontend/public"
writeFileSync(`${out}/favicon.svg`, icon(1.1, 110))
const png = (svg: string, size: number, name: string) => sharp(Buffer.from(svg)).resize(size, size).png().toFile(`${out}/${name}`)
await png(icon(1.1, 110), 192, "icon-192.png")
await png(icon(1.1, 110), 512, "icon-512.png")
await png(icon(0.82, 0), 512, "icon-512-maskable.png")
await png(icon(1, 0), 180, "apple-touch-icon.png")

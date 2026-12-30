import { Box, type SxProps } from "@mui/material"
import { useEffect, useRef, useState, type PointerEvent } from "react"
import type { Weapon } from "../../../shared/types"
import type { GameClient } from "../game/GameClient"

const PAD = 150
const DEAD_ZONE = 18
/** Drag distance in screen pixels that gives full power. */
const FULL_POWER = 110

const button: SxProps = {
  width: 68,
  height: 68,
  borderRadius: "50%",
  border: "3px solid white",
  bgcolor: "rgba(43,108,176,0.85)",
  color: "white",
  fontSize: 26,
  fontWeight: 800,
  touchAction: "none",
  cursor: "pointer",
}

/** Walk and jump on the left, a pull-to-aim rocket launcher on the right. Keyboard works too. */
interface Props {
  client: GameClient
  ready: boolean
  weapon: Weapon
  grenades: number
}

const ICONS: Record<Weapon, string> = { rocket: "🚀", grenade: "💣", hook: "🪝" }

export function Controls({ client, ready, weapon, grenades }: Props) {
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const origin = useRef<{ x: number; y: number } | null>(null)

  useKeyboard(client)
  useEffect(() => () => client.walk("release"), [client])

  const hold = (side: "left" | "right") => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId)
      client.walk(side, true)
    },
    onPointerUp: () => client.walk(side, false),
    onPointerCancel: () => client.walk(side, false),
    onLostPointerCapture: () => client.walk(side, false),
  })

  const drag = (event: PointerEvent<HTMLElement>) => {
    if (!origin.current) return null
    const x = event.clientX - origin.current.x
    const y = event.clientY - origin.current.y
    const distance = Math.hypot(x, y)
    const reach = Math.min(distance, FULL_POWER)
    setKnob(distance ? { x: (x / distance) * reach, y: (y / distance) * reach } : { x: 0, y: 0 })
    if (distance < DEAD_ZONE) return null
    // Slingshot: pull away from where you want to shoot.
    return { angle: Math.atan2(-y, -x), power: reach / FULL_POWER }
  }

  const release = (event: PointerEvent<HTMLElement>, shoot: boolean) => {
    const aim = drag(event)
    origin.current = null
    setKnob({ x: 0, y: 0 })
    if (aim && shoot) client.fire(aim)
    else client.aim(null)
  }

  const next = client.nextWeapon()
  const bottom = "calc(16px + env(safe-area-inset-bottom))"

  return (
    <>
      <Box sx={{ position: "absolute", left: 16, bottom, display: "flex", gap: 1.5, alignItems: "flex-end" }} onContextMenu={(event) => event.preventDefault()}>
        <Box component="button" aria-label="Gå vänster" sx={button} {...hold("left")}>◀</Box>
        <Box component="button" aria-label="Gå höger" sx={button} {...hold("right")}>▶</Box>
        <Box component="button" aria-label="Hoppa" sx={{ ...button, mb: 5 }} onPointerDown={() => client.jump()}>⤒</Box>
      </Box>

      <Box
        aria-label="Avfyra: dra bakåt och släpp"
        sx={{ position: "absolute", right: 12, bottom, width: PAD, height: PAD, borderRadius: "50%", border: "3px dashed white", bgcolor: "rgba(0,0,0,0.18)", touchAction: "none", cursor: "grab" }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          const rect = event.currentTarget.getBoundingClientRect()
          origin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
        }}
        onPointerMove={(event) => {
          if (origin.current) client.aim(drag(event))
        }}
        onPointerUp={(event) => release(event, true)}
        onPointerCancel={(event) => release(event, false)}
      >
        <Box sx={{ position: "absolute", left: PAD / 2 - 37, top: PAD / 2 - 37, width: 68, height: 68, borderRadius: "50%", border: "3px solid white", bgcolor: ready ? "rgba(229,72,77,0.9)" : "rgba(120,120,130,0.8)", display: "grid", placeItems: "center", fontSize: 30, pointerEvents: "none", transform: `translate(${knob.x}px, ${knob.y}px)` }}>
          {ICONS[weapon]}
        </Box>
      </Box>

      <Box component="button" aria-label="Byt vapen" onClick={() => client.switchWeapon()}
        sx={{ ...button, position: "absolute", right: 20, bottom: `calc(${PAD + 28}px + env(safe-area-inset-bottom))`, bgcolor: "rgba(31,79,130,0.9)", display: "grid", placeItems: "center", lineHeight: 1 }}>
        <span>{ICONS[next]}</span>
        <Box component="span" sx={{ fontSize: 13 }}>{next === "rocket" ? "raket" : next === "grenade" ? `x${grenades}` : "hake"}</Box>
      </Box>
    </>
  )
}

/** Arrows/A/D walk, W or Enter jumps, up/down aims, hold space to charge. */
function useKeyboard(client: GameClient) {
  useEffect(() => {
    let elevation = Math.PI / 4
    let chargingSince: number | null = null
    let frame = 0
    const held = new Set<string>()
    const current = () => ({
      angle: client.facing > 0 ? -elevation : Math.PI + elevation,
      power: chargingSince === null ? 0.5 : Math.min(1, (performance.now() - chargingSince) / 1500),
    })
    const loop = () => {
      frame = requestAnimationFrame(loop)
      const turn = Number(held.has("ArrowUp")) - Number(held.has("ArrowDown"))
      if (turn) elevation = Math.max(-1.4, Math.min(1.55, elevation + turn * 0.02))
      if (turn || chargingSince !== null) client.aim(current())
    }
    const down = (event: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(event.key)) event.preventDefault()
      if (event.repeat) return
      held.add(event.key)
      if (event.key === "ArrowLeft" || event.key === "a") client.walk("left", true)
      if (event.key === "ArrowRight" || event.key === "d") client.walk("right", true)
      if (event.key === "w" || event.key === "Enter") client.jump()
      if (event.key === "q") client.switchWeapon()
      if (event.key === " ") chargingSince = performance.now()
    }
    const up = (event: KeyboardEvent) => {
      held.delete(event.key)
      if (event.key === "ArrowLeft" || event.key === "a") client.walk("left", false)
      if (event.key === "ArrowRight" || event.key === "d") client.walk("right", false)
      if (event.key === " " && chargingSince !== null) {
        client.fire(current())
        chargingSince = null
      }
    }
    const blur = () => {
      held.clear()
      chargingSince = null
      client.walk("release")
    }
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    window.addEventListener("blur", blur)
    loop()
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
      window.removeEventListener("blur", blur)
    }
  }, [client])
}

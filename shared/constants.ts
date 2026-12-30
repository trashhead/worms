export const WORLD_WIDTH = 1800
export const WORLD_HEIGHT = 900
export const WATER_LEVEL = 855

export const TICK_RATE = 60
export const TURN_SECONDS = 45
export const BEARS_PER_PLAYER = 3
export const MIN_PLAYERS = 2
export const MAX_PLAYERS = 4
export const MAX_HP = 100

export const GRAVITY = 0.25
export const WALK_SPEED = 1.3
/** Tallest edge a toy steps up without jumping. */
export const MAX_CLIMB = 10
export const JUMP_VX = 2.4
export const JUMP_VY = 5.2

export const BEAR_HALF_WIDTH = 8
export const BEAR_HEIGHT = 24

export const ROCKET_MIN_SPEED = 3
export const ROCKET_MAX_SPEED = 18
export const ROCKET_RADIUS = 56
export const ROCKET_DAMAGE = 50
/** Sideways acceleration per tick at wind strength 1. */
export const WIND_FORCE = 0.07

/** Live mode: three respawns. */
export const LIVE_LIVES = 4
export const LIVE_RELOAD_SECONDS = 2
export const LIVE_RESPAWN_SECONDS = 3
export const LIVE_SHIELD_SECONDS = 2
export const LIVE_COUNTDOWN_SECONDS = 3
/** When the water starts to rise, and how fast (pixels per second). */
export const LIVE_FLOOD_AFTER_SECONDS = 180
export const LIVE_FLOOD_SPEED = 5

/** The pillow grenade bounces and goes off when the fuse runs out. */
export const GRENADE_FUSE_SECONDS = 3
export const GRENADE_RADIUS = 66
export const GRENADE_DAMAGE = 60
export const GRENADE_BOUNCE = 0.55
export const GRENADES_PER_CRATE = 2

export const CRATE_SIZE = 18
export const CRATE_FALL_SPEED = 1.3
/** How much of its sideways speed a blown crate keeps each tick. */
export const CRATE_DRAG = 0.97
/** Hit points a patch kit sews back. */
export const PATCH_HP = 40
export const MAX_CRATES = 4
/** Share of crates that fall past the floating islands. */
export const CRATE_BEHIND_CHANCE = 0.8
/** The grappling hook never runs out. */
export const HOOK_SPEED = 14
export const HOOK_RANGE = 460
export const HOOK_REEL_SPEED = 6
/** How far above the hook a toy can haul itself up onto a ledge or platform. */
export const HOOK_HOIST = 72
export const LIVE_CRATE_SECONDS = 20
/** Chance that a new turn starts with a crate drop. */
export const TURN_CRATE_CHANCE = 0.45

export const TEAM_COLORS = ["#e5484d", "#2f7de1", "#f2a20d", "#8e4ec6"]
export const TEAM_NAMES = ["Röda", "Blå", "Gula", "Lila"]

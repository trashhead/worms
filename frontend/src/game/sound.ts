/** Small synthesised effects: no audio files, so nothing to download or cache. */
const STORAGE_KEY = "kk-muted"

let context: AudioContext | null = null
let muted = localStorage.getItem(STORAGE_KEY) === "1"

// Browsers only allow sound after the player has touched the page.
const unlock = () => {
  context ??= new AudioContext()
  if (context.state === "suspended") void context.resume()
}
for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, unlock, { capture: true })

export const isMuted = () => muted

export function setMuted(value: boolean): void {
  muted = value
  localStorage.setItem(STORAGE_KEY, value ? "1" : "0")
}

interface Tone {
  wave?: OscillatorType
  from: number
  to: number
  seconds: number
  volume?: number
  delay?: number
}

/** A note that slides from one pitch to another and fades out. */
function tone({ wave = "sine", from, to, seconds, volume = 0.2, delay = 0 }: Tone): void {
  const audio = context!
  const start = audio.currentTime + delay
  const oscillator = audio.createOscillator()
  const gain = audio.createGain()
  oscillator.type = wave
  oscillator.frequency.setValueAtTime(from, start)
  oscillator.frequency.exponentialRampToValueAtTime(to, start + seconds)
  gain.gain.setValueAtTime(volume, start)
  gain.gain.exponentialRampToValueAtTime(0.001, start + seconds)
  oscillator.connect(gain).connect(audio.destination)
  oscillator.start(start)
  oscillator.stop(start + seconds)
}

/** A burst of filtered noise, for bangs, splashes and whooshes. */
function noise(seconds: number, from: number, to: number, volume = 0.3): void {
  const audio = context!
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * seconds), audio.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  const source = audio.createBufferSource()
  const filter = audio.createBiquadFilter()
  const gain = audio.createGain()
  source.buffer = buffer
  filter.type = "lowpass"
  filter.frequency.setValueAtTime(from, audio.currentTime)
  filter.frequency.exponentialRampToValueAtTime(to, audio.currentTime + seconds)
  gain.gain.setValueAtTime(volume, audio.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + seconds)
  source.connect(filter).connect(gain).connect(audio.destination)
  source.start()
}

const effects = {
  rocket: () => noise(0.35, 3000, 300, 0.2),
  hook: () => tone({ wave: "sawtooth", from: 500, to: 1100, seconds: 0.12, volume: 0.08 }),
  grenade: () => tone({ wave: "triangle", from: 180, to: 420, seconds: 0.15 }),
  boom: () => {
    noise(0.6, 1800, 60, 0.5)
    tone({ from: 130, to: 35, seconds: 0.45, volume: 0.4 })
  },
  splash: () => noise(0.4, 900, 4000, 0.18),
  bounce: () => tone({ from: 320, to: 140, seconds: 0.09, volume: 0.15 }),
  jump: () => tone({ from: 260, to: 620, seconds: 0.14, volume: 0.12 }),
  // A squeaky toy.
  hurt: () => tone({ wave: "square", from: 900, to: 500, seconds: 0.18, volume: 0.07 }),
  pickup: () => [660, 880, 1320].forEach((note, i) => tone({ from: note, to: note, seconds: 0.12, delay: i * 0.07 })),
  tick: () => tone({ from: 740, to: 740, seconds: 0.1, volume: 0.15 }),
  go: () => tone({ from: 1180, to: 1180, seconds: 0.3, volume: 0.18 }),
}

export function play(effect: keyof typeof effects): void {
  if (!muted && context?.state === "running") effects[effect]()
}

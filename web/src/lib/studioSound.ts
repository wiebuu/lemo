// "Sound like the original": the original singer was recorded with a studio's reverb on
// their voice, yours with a bare phone mic. This listens to how the original's voice
// rings on after they stop, and gives your take a room of about the same size and amount.

export interface StudioSound {
  /** 0..1, as the reverb slider */
  reverb: number
  /** how long the room rings, seconds */
  room: number
  /** 0..1, as the echo slider */
  echo: number
}

/** When the original can't be measured (no vocal stem, no clear phrase ends): a gentle studio. */
export const STUDIO_DEFAULT: StudioSound = { reverb: 0.35, room: 1.8, echo: 0.1 }

const HOP = 0.02 // s
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1]

/**
 * What's left of the voice after each place the singer stops: its level 200 ms later
 * (dB below the singing), and how fast it dies away (dB per second, 100–400 ms).
 * null: fewer than three clear stops to judge by.
 */
export function voiceTail(samples: Float32Array, sampleRate: number): { tailDb: number; decayDbPerSec: number } | null {
  const n = Math.floor(HOP * sampleRate)
  const db: number[] = []
  for (let i = 0; i + n <= samples.length; i += n) {
    let s = 0
    for (let j = i; j < i + n; j += 2) s += samples[j] * samples[j]
    db.push(10 * Math.log10(s / (n / 2) + 1e-10))
  }
  if (db.length < 100) return null
  const sung = [...db].sort((a, b) => a - b)[Math.floor(db.length * 0.75)]
  if (sung < -50) return null // silence
  const tails: number[] = [], decays: number[] = []
  for (let i = 5; i + 20 < db.length; i++) {
    const before = median(db.slice(i - 5, i))
    // a stop: singing just before, clearly falling 100 ms on, and nothing new for 400 ms
    if (before < sung - 8 || db[i + 5] > before - 7 || db[i - 1] < before - 6) continue
    let low = db[i + 2], fresh = false
    for (let k = i + 3; k <= i + 20; k++) {
      if (db[k] > low + 6) fresh = true
      low = Math.min(low, db[k])
    }
    if (fresh) continue
    const at100 = median(db.slice(i + 4, i + 7)), at200 = median(db.slice(i + 9, i + 12)), at400 = median(db.slice(i + 18, i + 21))
    tails.push(at200 - before)
    decays.push((at100 - at400) / 0.3)
    i += 20
  }
  if (tails.length < 3) return null
  return { tailDb: median(tails), decayDbPerSec: median(decays) }
}

/**
 * The reverb setting whose own tail is that far down (measured through the real effect
 * chain): −24 dB at 0.15, −15 dB at 0.38, −10 dB and wetter at 0.6 — never a swamp.
 */
const reverbFor = (tailDb: number) => clamp(tailDb < -15 ? 0.38 + ((tailDb + 15) / 9) * 0.23 : 0.38 + ((tailDb + 15) / 5) * 0.22, 0.12, 0.6)

/** The reverb for your voice that matches the original's tail. */
export function studioSound(original: Float32Array | null, sampleRate: number): StudioSound {
  const t = original && voiceTail(original, sampleRate)
  if (!t) return STUDIO_DEFAULT
  const reverb = reverbFor(t.tailDb)
  const room = clamp(60 / Math.max(1, t.decayDbPerSec), 1, 3.2)
  return { reverb: Math.round(reverb * 100) / 100, room: Math.round(room * 10) / 10, echo: Math.round(reverb * 25) / 100 }
}

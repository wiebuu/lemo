// A take sent to today's top: the voice as a small WAV and the pitch line as compact
// lists. Opening one from the board turns them back into a take.

import type { UserFrame } from './types'

/** What a take needs to count: a song from the library, 10 seconds of it, normal speed and the original key. */
export const TOP_MIN_SECONDS = 10
/** A take also needs at least this score, on every difficulty (as the server asks). */
export const TOP_MIN_SCORE = 0.01
export const TOP_RATE = 22050
/** Of the time the original singer sings in the part you sang, how much you must sing too. */
export const TOP_SUNG_SHARE = 0.1

/** Of the time the original sings between `from` and `to`, the share you sang too (as the server works it out). */
export function sungShare(frames: UserFrame[], notes: { startTime: number; endTime: number; sung?: boolean }[], from: number, to: number): number {
  const spans: [number, number][] = []
  for (const n of [...notes].filter((n) => n.sung !== false).sort((a, b) => a.startTime - b.startTime)) {
    const last = spans[spans.length - 1]
    if (last && n.startTime - last[1] < 0.15) last[1] = Math.max(last[1], n.endTime)
    else spans.push([n.startTime, n.endTime])
  }
  const part = spans.filter(([a, b]) => b > from && a < to).map(([a, b]) => [Math.max(a, from), Math.min(b, to)] as const)
  const total = part.reduce((s, [a, b]) => s + b - a, 0)
  if (total <= 0) return 0
  const ts = frames.map((f) => f.t)
  const gaps = ts.slice(1, 2001).map((t, i) => t - ts[i]).filter((d) => d > 0).sort((a, b) => a - b)
  const step = gaps.length ? Math.min(0.05, Math.max(0.005, gaps[gaps.length >> 1])) : 0.01
  let i = 0, n = 0
  for (const f of [...frames].filter((f) => f.midi !== null).sort((a, b) => a.t - b.t)) {
    while (i < part.length && part[i][1] < f.t) i++
    if (i === part.length) break
    if (part[i][0] <= f.t && f.t <= part[i][1]) n++
  }
  return Math.min(1, (n * step) / total)
}

/** One take on today's boards, as far as its place needs it. */
interface Placed { id: string; score: number; songId: string; mine: boolean; toleranceCents: number | null }

/**
 * A take's place on its own difficulty's board, counted from the takes on it: by its id once it's
 * listed, else where its score would land (your earlier take of the song makes room for it).
 */
export function placeOn(entries: Placed[], levelOf: (cents: number | null) => number, take: { id?: string; score: number; songId: string; toleranceCents: number | null }): number {
  const board = entries.filter((e) => levelOf(e.toleranceCents) === levelOf(take.toleranceCents)).sort((a, b) => b.score - a.score)
  const at = take.id ? board.findIndex((e) => e.id === take.id) : -1
  if (at >= 0) return at + 1
  return board.filter((e) => e.score >= take.score && !(e.mine && e.songId === take.songId)).length + 1
}

const r = (v: number, d: number) => Math.round(v * d) / d

export interface PackedFrames {
  t: number[]
  m: (number | null)[]
  c: number[]
  l: (number | null)[]
}

export function packFrames(frames: UserFrame[]): PackedFrames {
  return {
    t: frames.map((f) => r(f.t, 1000)),
    m: frames.map((f) => (f.midi === null ? null : r(f.midi, 100))),
    c: frames.map((f) => r(f.clarity, 100)),
    l: frames.map((f) => (f.level === undefined ? null : r(f.level, 10))),
  }
}

export function unpackFrames(p: { t: number[]; m: (number | null)[]; c: number[]; l?: (number | null)[] }): UserFrame[] {
  return p.t.map((t, i) => {
    const f: UserFrame = { t, midi: p.m[i] ?? null, clarity: p.c[i] ?? 0 }
    const l = p.l?.[i]
    if (l !== null && l !== undefined) f.level = l
    return f
  })
}

/** Down to `rate` (low-passed first, so nothing folds back as noise), as 16-bit mono WAV. */
export function wavOf(samples: Float32Array, sampleRate: number, rate = TOP_RATE): Blob {
  const step = sampleRate / rate
  const n = Math.floor((samples.length * rate) / sampleRate + 1e-9)
  const out = new Int16Array(n)
  // a proper low-pass before taking fewer samples (a plain average lets the hiss above the new
  // limit fold back down as a harsh noise): a windowed sinc, cut a little below the new limit
  const taps = step > 1.01 ? 63 : 1
  const h = new Float32Array(taps)
  const fc = (0.42 * rate) / sampleRate
  const mid = (taps - 1) / 2
  let norm = 0
  for (let k = 0; k < taps; k++) {
    const x = k - mid
    const sinc = x === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x)
    const w = taps === 1 ? 1 : 0.42 - 0.5 * Math.cos((2 * Math.PI * k) / (taps - 1)) + 0.08 * Math.cos((4 * Math.PI * k) / (taps - 1)) // Blackman
    h[k] = sinc * w
    norm += h[k]
  }
  for (let k = 0; k < taps; k++) h[k] /= norm
  for (let i = 0; i < n; i++) {
    const c = Math.round(i * step) - mid
    let sum = 0
    for (let k = 0; k < taps; k++) {
      const j = c + k
      if (j >= 0 && j < samples.length) sum += samples[j] * h[k]
    }
    const v = Math.max(-1, Math.min(1, sum))
    out[i] = Math.round(v * 32767)
  }
  const head = new DataView(new ArrayBuffer(44))
  const text = (o: number, s: string) => [...s].forEach((ch, k) => head.setUint8(o + k, ch.charCodeAt(0)))
  text(0, 'RIFF')
  head.setUint32(4, 36 + out.byteLength, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  head.setUint32(16, 16, true)
  head.setUint16(20, 1, true) // PCM
  head.setUint16(22, 1, true) // mono
  head.setUint32(24, rate, true)
  head.setUint32(28, rate * 2, true)
  head.setUint16(32, 2, true)
  head.setUint16(34, 16, true)
  text(36, 'data')
  head.setUint32(40, out.byteLength, true)
  return new Blob([head.buffer, out.buffer], { type: 'audio/wav' })
}

// Your voice, from the voice test: the lowest and highest notes you can sing, and where your
// voice sits. Kept with the singing course's progress (so it follows your account like the
// course does) and used everywhere: your voice type, the songs that fit it, the course's home note.

import { midiToNoteName } from './music'

export interface VoiceRange {
  /** lowest and highest note you sang back (MIDI) */
  low: number
  high: number
  /** where your voice sits most easily (MIDI, may be fractional) */
  mid: number
  /** when the test was taken (ms) */
  at?: number
}

/** A song's [low, high, middle] sung notes (MIDI), from the server's catalog. */
export type SongRange = [number, number, number]

export const VOICE_TYPES = [
  { id: 'bass', name: 'Bass', about: 'The lowest voice: deep, warm and full.' },
  { id: 'baritone', name: 'Baritone', about: 'A low-middle voice, the most common for men.' },
  { id: 'tenor', name: 'Tenor', about: 'A high voice that rings out on the top notes.' },
  { id: 'alto', name: 'Alto', about: 'The lowest of the higher voices: rich and dark.' },
  { id: 'mezzo', name: 'Mezzo-soprano', about: 'A middle voice, the most common for women.' },
  { id: 'soprano', name: 'Soprano', about: 'The highest voice: bright and light at the top.' },
] as const
export type VoiceType = (typeof VOICE_TYPES)[number]

/**
 * The voice type from where a voice sits: half the middle of its range, half the note it
 * hums most easily. Untrained voices reach less far, so where it sits says more than the ends.
 */
export function voiceType(v: VoiceRange): VoiceType {
  const centre = ((v.low + v.high) / 2 + v.mid) / 2
  const i = centre < 51.5 ? 0 : centre < 55 ? 1 : centre < 59.5 ? 2 : centre < 63.5 ? 3 : centre < 67 ? 4 : 5
  return VOICE_TYPES[i]
}

export const rangeText = (low: number, high: number) => `${midiToNoteName(low)} – ${midiToNoteName(high)}`

export interface Fit {
  /** 0–100: how well the song sits in your voice */
  score: number
  /** sing it an octave down (-12) or up (12) — how a man sings a woman's song and back */
  shift: 0 | 12 | -12
}

/**
 * How well a song fits a voice: every semitone the song goes past either end of your range
 * costs a lot, every semitone its middle is away from yours a little. An octave down or up
 * is tried too (a small cost, it's a step more to think about).
 */
export function songFit(v: VoiceRange, r: SongRange): Fit {
  let best: Fit = { score: 0, shift: 0 }
  for (const shift of [0, -12, 12] as const) {
    const [low, high, mid] = [r[0] + shift, r[1] + shift, r[2] + shift]
    const out = Math.max(0, v.low - low) + Math.max(0, high - v.high)
    const score = 100 - out * 11 - Math.abs(mid - v.mid) * 3.5 - (shift ? 6 : 0)
    if (score > best.score) best = { score: Math.round(score), shift }
  }
  return best
}

/** The songs that fit a voice best, best first; equally good ones by how well known they are. */
export function bestSongs<T extends { range?: SongRange | null; views?: number | null }>(v: VoiceRange, songs: T[], min = 45): (T & { fit: Fit })[] {
  return songs
    .flatMap((s) => (s.range ? [{ ...s, fit: songFit(v, s.range) }] : []))
    .filter((s) => s.fit.score >= min)
    .sort((a, b) => b.fit.score + Math.log10((b.views ?? 0) + 1) * 2 - (a.fit.score + Math.log10((a.views ?? 0) + 1) * 2))
}

/** The singing course's home note (Sa / Do / 1) for a voice: near its bottom, with the octave above in reach. */
export function homeFor(v: VoiceRange): number {
  const h = Math.min(v.low + 2, v.high - 13)
  return Math.max(40, Math.min(64, Math.round(Math.max(v.low, h))))
}

/** A whole test's result from what was sung: the notes matched going down and going up, and the easy note. */
export function rangeFrom(easy: number, matched: number[]): VoiceRange {
  const all = [easy, ...matched]
  const low = Math.min(...all)
  const high = Math.max(...all)
  const mid = Math.round(((easy + (low + high) / 2) / 2) * 10) / 10
  return { low, high: Math.max(high, low + 3), mid: Math.min(Math.max(mid, low + 1), Math.max(high, low + 3) - 1), at: Date.now() }
}

/** Songs for your voice, for a list: the best fits first, a close fit in your own languages above a slightly closer one elsewhere. */
export function songsForYou<T extends { range?: SongRange | null; views?: number | null; lang?: string | null }>(v: VoiceRange, songs: T[], own: string[]): (T & { fit: Fit })[] {
  const rank = (s: T & { fit: Fit }) => s.fit.score + Math.log10((s.views ?? 0) + 1) * 2 + (s.lang && own.includes(s.lang) ? 8 : 0)
  return bestSongs(v, songs).sort((a, b) => rank(b) - rank(a))
}

export const fitText = (f: Fit) => `${f.score}% fit${f.shift ? ` · octave ${f.shift < 0 ? 'lower' : 'higher'}` : ''}`

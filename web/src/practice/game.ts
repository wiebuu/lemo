// The note run: blocks come from the right, you sing each one while it crosses the line.
// Levels never end — each is built from its number, so a level is the same every time
// (a fair best score), and they slowly get faster, wider and stricter.

import type { MicReading } from '../audio/mic'
import { SCALE } from './course'
import { octaveFor } from './trainer'

export interface GameNote {
  /** semitones above home */
  semi: number
  /** seconds from the start of the round */
  start: number
  dur: number
}

export interface GameLevel {
  level: number
  notes: GameNote[]
  /** how close counts, cents */
  tol: number
  /** seconds of notes visible ahead of the line */
  ahead: number
  /** the round's length, seconds */
  length: number
  /** lowest and highest note, semitones above home */
  low: number
  high: number
  /** what's new at this level, for the card before it */
  about: string
}

/** Score needed to open the next level. */
export const PASS = 60
/** The first part of a block is for getting onto the note: this share of it is enough for full marks. */
const FULL = 0.75
/** What you sing is heard a moment later (mic and analysis), so it's matched that far back. */
export const LATENCY = 0.12

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t))

function pool(level: number): number[] {
  if (level <= 1) return [0, 2, 4]
  if (level === 2) return [0, 2, 4, 5, 7]
  if (level <= 4) return SCALE.slice(0, 6)
  if (level <= 8) return [...SCALE]
  if (level <= 14) return [-5, -3, -1, ...SCALE]
  return [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
}

function about(level: number): string {
  if (level === 1) return 'Three notes, slow.'
  if (level === 2) return 'Five notes.'
  if (level === 3) return 'Six notes, a little quicker.'
  if (level === 5) return 'The whole scale.'
  if (level === 9) return 'Low notes join in.'
  if (level === 15) return 'Every half step.'
  return level < 15 ? 'A little faster, a little wider.' : 'Faster and finer.'
}

export function buildLevel(level: number): GameLevel {
  let seed = (level * 7919 + 13) % 2147483647
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const notes: GameNote[] = []
  const from = pool(level)
  const count = Math.round(lerp(10, 28, (level - 1) / 24))
  const dur = lerp(2.2, 0.8, (level - 1) / 30)
  const gap = lerp(0.45, 0.15, (level - 1) / 20)
  const reach = level < 4 ? 1 : level < 10 ? 2 : level < 18 ? 3 : 5 // how many places it may jump
  let at = from.indexOf(0)
  let t = 0
  for (let i = 0; i < count; i++) {
    if (i) {
      let step = 0
      while (!step) step = Math.round((rand() * 2 - 1) * reach)
      if (at + step < 0 || at + step >= from.length) step = -step
      at = Math.min(from.length - 1, Math.max(0, at + step))
    }
    // now and then a long one to hold
    const d = dur * (i && i % 5 === 4 ? 1.6 : 1)
    notes.push({ semi: from[at], start: t, dur: Math.round(d * 100) / 100 })
    t += d + gap
  }
  return {
    level,
    notes,
    tol: Math.round(lerp(55, 30, (level - 1) / 24)),
    ahead: lerp(5, 3.2, (level - 1) / 24),
    length: t - gap,
    low: Math.min(...notes.map((n) => n.semi)),
    high: Math.max(...notes.map((n) => n.semi)),
    about: about(level),
  }
}

export const gameStars = (score: number) => (score >= 90 ? 3 : score >= 75 ? 2 : score >= PASS ? 1 : 0)

/** The highest level open: one past the last one passed. */
export function openLevel(best: Record<string, number> | undefined): number {
  let n = 1
  while ((best?.[n] ?? 0) >= PASS) n++
  return n
}

/** One round: where your voice is, and how much of each block you filled. */
export class GameRun {
  /** seconds on key, per note */
  hit: number[]
  /** your voice as drawn: time in the round and pitch in semitones above home (null = silence) */
  trail: { t: number; y: number | null }[] = []
  /** on a block and in tune right now */
  on = false
  private octave = 0
  private smooth: number | null = null
  private last: number | null = null
  readonly level: GameLevel

  constructor(level: GameLevel) {
    this.level = level
    this.hit = level.notes.map(() => 0)
  }

  noteAt(t: number): number {
    return this.level.notes.findIndex((n) => t >= n.start && t < n.start + n.dur)
  }

  /** Feed one mic reading taken at time `t` of the round. */
  push(r: MicReading, home: number, t: number) {
    const dt = this.last === null ? 0 : Math.max(0, Math.min(0.1, t - this.last))
    this.last = t
    const sung = t - LATENCY
    if (r.midi === null) {
      this.on = false
      this.smooth = null
      this.trail.push({ t: sung, y: null })
      return
    }
    const i = this.noteAt(sung)
    // between blocks: judge the octave against the one coming
    const near = i >= 0 ? this.level.notes[i] : this.level.notes.find((n) => n.start > sung) ?? this.level.notes.at(-1)!
    const raw = (r.midi - (home + near.semi)) * 100
    this.octave = octaveFor(raw, this.octave)
    const y = r.midi - home - 12 * this.octave
    this.smooth = this.smooth === null || Math.abs(y - this.smooth) > 0.8 ? y : this.smooth + 0.35 * (y - this.smooth)
    this.trail.push({ t: sung, y: this.smooth })
    this.on = i >= 0 && Math.abs(this.smooth - near.semi) * 100 <= this.level.tol
    if (this.on) this.hit[i] += dt
  }

  /** 0–1: how full note i is */
  fill(i: number) {
    return Math.min(1, this.hit[i] / (this.level.notes[i].dur * FULL))
  }

  /** 0–100 */
  get score() {
    return Math.round((this.level.notes.reduce((a, _, i) => a + this.fill(i), 0) / this.level.notes.length) * 100)
  }

  /** notes mostly sung */
  get got() {
    return this.level.notes.filter((_, i) => this.fill(i) >= 0.6).length
  }

  get singing() {
    return this.hit.reduce((a, b) => a + b, 0)
  }
}

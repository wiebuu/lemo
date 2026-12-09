// What the singing course remembers: notation, home note, lessons done (best result each).
// Kept in this browser; when signed in it also goes to your account (state/cloud.ts listens),
// so it follows you to any device. Small on purpose: this file is shared with the main app.

import { defaultNotation, type Notation } from './course'
import type { VoiceRange } from '../lib/voice'

export interface Progress {
  notation: Notation
  /** home note (Sa / Do / 1) as a MIDI note */
  home: number
  /** done the "find your voice" step */
  voiceSet: boolean
  /** the voice test's result (the same test everywhere: course, songs for your voice, profile) */
  voice?: VoiceRange
  /** best test result per lesson */
  best: Record<string, { acc: number; stars: number }>
  free: { line: string; hold: number; autoplay: boolean }
  /** practice done per day (local date): seconds singing and notes sung */
  log?: Record<string, { sec: number; notes: number }>
  /** the note game: best score (0–100) per level, and rounds played */
  game?: { best: Record<string, number>; plays: number }
  /** when this was last changed (ms) — the newer copy's settings win */
  updatedAt?: number
}

export const COURSE_KEY = 'lemody.course'
/** fired on window after a save here (cloud uploads it) */
export const COURSE_SAVED = 'lemody:course-saved'
/** fired on window when your account's copy arrived (an open course reloads) */
export const COURSE_LOADED = 'lemody:course-loaded'

/** What's stored here, as it is (null when the course was never opened in this browser). */
export function storedProgress(): Partial<Progress> | null {
  try {
    const raw = localStorage.getItem(COURSE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function loadProgress(): Progress {
  const base: Progress = { notation: defaultNotation(), home: 48, voiceSet: false, best: {}, free: { line: '', hold: 1, autoplay: true } }
  const p = { ...base, ...storedProgress() }
  return p.voice ? { ...p, voiceSet: true } : p
}

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Today's practice with a stage or a round added (the last year or so is kept). */
export function addPractice(log: Progress['log'], seconds: number, notes: number, day = dayKey()): NonNullable<Progress['log']> {
  const was = log?.[day] ?? { sec: 0, notes: 0 }
  const next = { ...log, [day]: { sec: Math.round(was.sec + seconds), notes: was.notes + notes } }
  const days = Object.keys(next).sort()
  for (const old of days.slice(0, Math.max(0, days.length - 400))) delete next[old]
  return next
}

/** Days in a row with practice, up to today (or yesterday, while today is still ahead). */
export function practiceStreak(log: Progress['log'], today = new Date()): number {
  const d = new Date(today)
  if (!log?.[dayKey(d)]) d.setDate(d.getDate() - 1)
  let n = 0
  while (log?.[dayKey(d)]) {
    n++
    d.setDate(d.getDate() - 1)
  }
  return n
}

/** Save a change made here (stamped now, and sent on to your account when signed in). */
export function saveProgress(p: Progress) {
  const next = { ...p, updatedAt: Date.now() }
  writeProgress(next)
  window.dispatchEvent(new CustomEvent(COURSE_SAVED, { detail: next }))
}

export function writeProgress(p: Partial<Progress>) {
  try {
    localStorage.setItem(COURSE_KEY, JSON.stringify(p))
  } catch {
    /* storage blocked */
  }
}

/**
 * Two copies (this browser's and your account's) into one, losing nothing: every lesson done
 * on either stays done, with the better result; "found your voice" on either counts; the rest
 * (notation, home note, free-practice line) comes from whichever copy changed last.
 */
export function mergeProgress(a: Partial<Progress> | null, b: Partial<Progress> | null): Partial<Progress> {
  if (!a) return b ?? {}
  if (!b) return a
  const [older, newer] = (a.updatedAt ?? 0) > (b.updatedAt ?? 0) ? [b, a] : [a, b]
  const best: Progress['best'] = { ...older.best }
  for (const [id, r] of Object.entries(newer.best ?? {})) {
    const o = best[id]
    best[id] = !o ? r : { stars: Math.max(o.stars, r.stars), acc: Math.max(o.acc, r.acc) }
  }
  // practice time and game scores: the fuller of the two, day by day and level by level
  const log: NonNullable<Progress['log']> = { ...older.log }
  for (const [day, r] of Object.entries(newer.log ?? {})) {
    const o = log[day]
    log[day] = !o ? r : { sec: Math.max(o.sec, r.sec), notes: Math.max(o.notes, r.notes) }
  }
  const scores: Record<string, number> = { ...older.game?.best }
  for (const [lv, v] of Object.entries(newer.game?.best ?? {})) scores[lv] = Math.max(scores[lv] ?? 0, v)
  return {
    ...older,
    ...newer,
    best,
    ...(older.log || newer.log ? { log } : {}),
    ...(older.game || newer.game ? { game: { best: scores, plays: Math.max(older.game?.plays ?? 0, newer.game?.plays ?? 0) } } : {}),
    voiceSet: !!(older.voiceSet || newer.voiceSet),
    ...(newer.voice || older.voice ? { voice: newer.voice ?? older.voice } : {}),
    updatedAt: Math.max(older.updatedAt ?? 0, newer.updatedAt ?? 0),
  }
}

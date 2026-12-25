// Working out your progress from your finished tests (newest first), for the profile page.

import type { HistoryTest } from '../api/analyzer'
import type { MetricKey } from './types'

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
const scored = (h: HistoryTest[]) => h.filter((x) => x.score != null)

/** Monday of the week a day is in (at noon, so summer time can't move it to another day). */
export function weekStart(d: Date) {
  const x = new Date(d)
  x.setHours(12, 0, 0, 0)
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7))
  return x
}

export interface WeekNumbers { tests: number; minutes: number; score: number | null }

/** This week (Monday to today) and the whole of last week. */
export function thisWeek(history: HistoryTest[], today: Date, dayOf: (d: Date) => string): { now: WeekNumbers; before: WeekNumbers } {
  const monday = weekStart(today)
  const last = new Date(monday)
  last.setDate(monday.getDate() - 7)
  const [from, lastFrom] = [dayOf(monday), dayOf(last)]
  const sum = (xs: HistoryTest[]) => ({
    tests: xs.length,
    minutes: Math.round(xs.reduce((n, h) => n + h.seconds, 0) / 60),
    score: avg(scored(xs).map((h) => h.score!)),
  })
  return { now: sum(history.filter((h) => h.day >= from)), before: sum(history.filter((h) => h.day >= lastFrom && h.day < from)) }
}

const RECENT = 15

/** Each skill's average over your last 15 tests, and over the 15 before (null with fewer than 5 of those). */
export function skillRows(history: HistoryTest[], keys: MetricKey[]): { k: MetricKey; now: number; then: number | null }[] {
  const tests = scored(history)
  if (tests.length < 3) return []
  const recent = tests.slice(0, RECENT)
  const earlier = tests.slice(RECENT, RECENT * 2)
  const of = (xs: HistoryTest[], k: MetricKey) => avg(xs.map((h) => h.scores?.[k]).filter((v): v is number => v != null))
  return keys
    .map((k) => ({ k, now: of(recent, k), then: earlier.length >= 5 ? of(earlier, k) : null }))
    .filter((r): r is { k: MetricKey; now: number; then: number | null } => r.now != null)
}

/** The songs with two finished tests or more, the last sung first. */
export function songsAgain(history: HistoryTest[]) {
  const by = new Map<string, HistoryTest[]>()
  for (const h of scored(history)) if (h.songId) by.set(h.songId, [...(by.get(h.songId) ?? []), h])
  return [...by.entries()]
    .filter(([, xs]) => xs.length >= 2)
    .map(([id, xs]) => {
      const old = [...xs].reverse()
      return { id, title: xs[0].title, artist: xs[0].artist, tries: xs.length, first: old[0].score!, best: Math.max(...xs.map((x) => x.score!)), last: xs[0].score!, values: old.slice(-12).map((x) => x.score!), at: xs[0].at }
    })
    .sort((a, b) => b.at - a.at)
}

/** [level 1–5, lowest note, highest note] per song. */
export type Levels = Record<string, [number, number, number]>

/**
 * The level to sing next: the hardest level you already score well on (70%+ on average over two
 * tests or more), plus one. With few tests yet: the easiest level you've been singing.
 */
export function nextLevel(history: HistoryTest[], levels: Levels): number {
  const per = new Map<number, number[]>()
  for (const h of scored(history)) {
    const l = h.songId ? levels[h.songId]?.[0] : undefined
    if (l) per.set(l, [...(per.get(l) ?? []), h.score!])
  }
  let good = 0
  for (const [l, xs] of per) if (xs.length >= 2 && avg(xs)! >= 0.7) good = Math.max(good, l)
  if (good) return Math.min(5, good + 1)
  return per.size ? Math.min(...per.keys()) : 1
}

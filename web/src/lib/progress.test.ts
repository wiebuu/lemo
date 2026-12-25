import { describe, expect, it } from 'vitest'
import type { HistoryTest } from '../api/analyzer'
import { nextLevel, skillRows, songsAgain, thisWeek, weekStart } from './progress'

const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
let at = 1000
/** newest first, like the server's */
const test = (songId: string, score: number | null, on = '2026-12-23', seconds = 60, scores: Record<string, number> | null = null) =>
  ({ id: at, at: at--, day: on, songId, title: songId, artist: '', seconds, score, scores }) as unknown as HistoryTest

describe('progress', () => {
  it('starts the week on Monday, also on a Sunday', () => {
    expect(day(weekStart(new Date(2026, 11, 25)))).toBe('2026-12-21')
    expect(day(weekStart(new Date(2026, 11, 27)))).toBe('2026-12-21')
    expect(day(weekStart(new Date(2026, 11, 21)))).toBe('2026-12-21')
  })
  it('counts this week and the whole of the last one', () => {
    const w = thisWeek([test('a', 0.8, '2026-12-22', 90), test('b', 0.6, '2026-12-21', 90), test('c', 0.5, '2026-12-20'), test('d', 0.9, '2026-12-13')], new Date(2026, 11, 25), day)
    expect(w.now).toEqual({ tests: 2, minutes: 3, score: 0.7 })
    expect(w.before).toEqual({ tests: 1, minutes: 1, score: 0.5 })
  })
  it('compares skills with the tests before only when there are enough of them', () => {
    const many = (n: number, shape: number) => Array.from({ length: n }, () => test('a', 0.7, '2026-12-22', 60, { shape }))
    expect(skillRows(many(2, 0.8), ['shape'])).toEqual([])
    expect(skillRows([...many(15, 0.75), ...many(4, 0.5)], ['shape', 'tone'])).toEqual([{ k: 'shape', now: 0.75, then: null }])
    expect(skillRows([...many(15, 0.75), ...many(5, 0.5)], ['shape'])[0].then).toBe(0.5)
  })
  it('lists songs sung again: first, latest and best score', () => {
    const [s, ...rest] = songsAgain([test('a', 0.8), test('b', 0.4), test('a', 0.9), test('a', 0.6), test('a', null)])
    expect(rest).toEqual([])
    expect(s).toMatchObject({ id: 'a', tries: 3, first: 0.6, last: 0.8, best: 0.9, values: [0.6, 0.9, 0.8] })
  })
  it('goes one level up from the hardest one you sing well', () => {
    const levels = { a: [2, 50, 60], b: [4, 50, 60], c: [5, 50, 60] } as Record<string, [number, number, number]>
    expect(nextLevel([], levels)).toBe(1)
    expect(nextLevel([test('a', 0.8), test('a', 0.7), test('b', 0.4), test('b', 0.5)], levels)).toBe(3)
    expect(nextLevel([test('c', 0.9), test('c', 0.9)], levels)).toBe(5)
    expect(nextLevel([test('b', 0.9)], levels)).toBe(4)
  })
})

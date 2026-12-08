import { describe, expect, it } from 'vitest'
import { GameRun, LATENCY, buildLevel, openLevel } from './game'

const HOME = 48
const read = (midi: number | null) => ({ ctxTime: 0, level: 0.1, midi, clarity: 0.9, kind: midi === null ? ('silence' as const) : ('voiced' as const) })

/** Sing a whole round, `off` semitones away from every block. */
function play(level: number, off: number | null) {
  const run = new GameRun(buildLevel(level))
  for (let t = 0; t < run.level.length + 0.5; t += 0.01) {
    const i = run.noteAt(t - LATENCY)
    run.push(read(off === null || i < 0 ? null : HOME + run.level.notes[i].semi + off), HOME, t)
  }
  return run
}

describe('note run', () => {
  it('builds the same level every time, and harder levels are quicker and stricter', () => {
    expect(buildLevel(7)).toEqual(buildLevel(7))
    expect(buildLevel(30).tol).toBeLessThan(buildLevel(1).tol)
    expect(buildLevel(30).notes[0].dur).toBeLessThan(buildLevel(1).notes[0].dur)
    expect(buildLevel(200).notes.length).toBeGreaterThan(0)
  })
  it('scores singing on the blocks, in your octave or another, and not singing off them', () => {
    expect(play(1, 0).score).toBe(100)
    expect(play(3, 12).score).toBe(100)
    expect(play(3, 2).score).toBe(0)
    expect(play(3, null).score).toBe(0)
  })
  it('opens the next level once one is passed', () => {
    expect(openLevel(undefined)).toBe(1)
    expect(openLevel({ 1: 80, 2: 40 })).toBe(2)
    expect(openLevel({ 1: 80, 2: 75, 3: 61 })).toBe(4)
  })
})

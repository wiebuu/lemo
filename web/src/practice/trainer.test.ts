import { describe, expect, it } from 'vitest'
import { Trainer } from './trainer'

const HOME = 48
/** Sing `semis` semitones away from the current note for a moment; returns what the trainer reads. */
function sing(t: Trainer, semis: number) {
  for (let i = 0; i < 30; i++) t.push({ ctxTime: 0, level: 0.1, midi: HOME + semis, clarity: 0.9, kind: 'voiced' }, HOME, 99, false)
  return Math.round(t.cents ?? NaN)
}

describe('Trainer: how far from the note', () => {
  it('too high stays too high, too low stays too low (no flipping to the other end)', () => {
    const t = new Trainer()
    t.load([0])
    expect(sing(t, 7)).toBe(700)
    expect(sing(t, 9)).toBe(900)
    const u = new Trainer()
    u.load([0])
    expect(sing(u, -7)).toBe(-700)
  })

  it('the same note an octave up or down still counts', () => {
    const t = new Trainer()
    t.load([0])
    expect(sing(t, 12)).toBe(0)
    expect(t.inTune).toBe(true)
    const u = new Trainer()
    u.load([0])
    expect(sing(u, -12.2)).toBe(-20)
  })
})

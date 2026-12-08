import { describe, expect, it } from 'vitest'
import { SongClock, Spring } from './smooth'

describe('SongClock', () => {
  it('moves evenly although the audio clock steps, and stays in time', () => {
    const c = new SongClock()
    const steps: number[] = []
    let prev = 0
    for (let i = 0; i <= 600; i++) {
      const now = i / 60
      const raw = Math.floor(now / 0.04) * 0.04 // an audio clock that moves in 40 ms jumps
      const t = c.read(raw, now)
      if (i > 120) steps.push(t - prev)
      prev = t
    }
    expect(Math.max(...steps)).toBeLessThan(0.024)
    expect(Math.min(...steps)).toBeGreaterThan(0.01)
    expect(Math.abs(prev - 10)).toBeLessThan(0.05)
  })
  it('takes a seek at once, and rests when paused', () => {
    const c = new SongClock()
    for (let i = 0; i < 60; i++) c.read(i / 60, i / 60)
    expect(c.read(30, 1.02)).toBe(30)
    for (let i = 0; i < 60; i++) c.read(30, 1.04 + i / 60)
    expect(c.running).toBe(false)
    expect(c.read(30, 2.1)).toBe(30)
  })
})

describe('Spring', () => {
  it('arrives without overshooting', () => {
    const s = new Spring(0, 3)
    let max = 0
    for (let i = 0; i < 240; i++) max = Math.max(max, s.step(10, 1 / 60))
    expect(max).toBeLessThanOrEqual(10)
    expect(s.x).toBeCloseTo(10, 1)
  })
})

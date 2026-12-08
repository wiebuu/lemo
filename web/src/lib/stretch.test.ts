import { describe, expect, it } from 'vitest'
import { timeStretch } from './stretch'

const SR = 8000
const tone = (hz: number, secs: number) => Float32Array.from({ length: SR * secs }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / SR))
/** cycles per second, counted over [from, to] seconds */
const pitch = (x: Float32Array, from: number, to: number) => {
  let c = 0
  for (let i = Math.round(from * SR) + 1; i < to * SR; i++) if (x[i - 1] < 0 && x[i] >= 0) c++
  return c / (to - from)
}
const rms = (x: Float32Array, from: number, to: number) => Math.sqrt(x.slice(from * SR, to * SR).reduce((s, v) => s + v * v, 0) / ((to - from) * SR))

describe('speed without changing pitch', () => {
  for (const speed of [0.5, 0.75, 1.25]) {
    it(`${speed}×: ${1 / speed < 1 ? 'shorter' : 'longer'}, same note, same loudness`, () => {
      const [out] = timeStretch([tone(220, 4)], SR, speed)
      expect(out.length).toBe(Math.round((SR * 4) / speed))
      const end = 4 / speed - 0.3
      expect(Math.abs(pitch(out, 0.5, end) - 220)).toBeLessThan(4)
      expect(rms(out, 0.5, end)).toBeGreaterThan(0.32) // 0.354 in: nothing cancels
    })
  }
  it('a moment in the song lands at that moment ÷ speed', () => {
    const x = new Float32Array(SR * 6)
    for (let i = 0; i < 400; i++) x[SR * 3 + i] = Math.sin((2 * Math.PI * 500 * i) / SR)
    const [out] = timeStretch([x], SR, 0.75)
    const at = out.findIndex((v) => Math.abs(v) > 0.3) / SR
    expect(Math.abs(at - 4)).toBeLessThan(0.07)
  })
  it('both channels move together, and 1× is untouched', () => {
    const l = tone(220, 2), r = tone(330, 2)
    const [a, b] = timeStretch([l, r], SR, 0.8)
    expect(a.length).toBe(b.length)
    expect(timeStretch([l], SR, 1)[0]).toEqual(l)
  })
})

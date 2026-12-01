import { describe, expect, it } from 'vitest'
import { levelTake, sungLevel, takeGain } from './level'

const sine = (amp: number, seconds = 2, sr = 16000) =>
  Float32Array.from({ length: seconds * sr }, (_, i) => amp * Math.sin((2 * Math.PI * 220 * i) / sr))

const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length)

describe('your take, levelled for listening back', () => {
  it('a quiet take is brought up to singing level', () => {
    const out = levelTake(sine(0.02))
    expect(rms(out)).toBeGreaterThan(0.1)
    expect(rms(out)).toBeLessThan(0.14)
  })
  it('a loud take is pulled down a little, never squashed', () => {
    expect(takeGain(sine(0.3))).toBeLessThan(1)
    expect(takeGain(sine(0.9))).toBe(0.4)
  })
  it('is matched to the original singer: as loud as they are over the same part', () => {
    const quiet = levelTake(sine(0.02), 0.09)
    expect(rms(quiet)).toBeCloseTo(0.09, 2)
    const loud = levelTake(sine(0.2), 0.09)
    expect(rms(loud)).toBeCloseTo(0.09, 2)
  })
  it('a strange reference level is kept sensible', () => {
    expect(rms(levelTake(sine(0.05), 0.001))).toBeGreaterThan(0.03) // a near-silent vocal stem
    expect(rms(levelTake(sine(0.05), 0.9))).toBeLessThan(0.3) // a clipped one
  })
  it('reading every 4th sample gives the same level', () => {
    const x = sine(0.1)
    expect(sungLevel(x, 4)).toBeCloseTo(sungLevel(x), 2)
  })
  it('never clips', () => {
    const loud = sine(0.02)
    loud[1000] = 0.5 // a sudden loud moment, far above the rest
    expect(Math.max(...levelTake(loud).map(Math.abs))).toBeLessThan(1)
  })
  it('silence stays silence (no noise pumped up)', () => expect(takeGain(new Float32Array(32000))).toBe(1))
  it('the boost has a limit', () => expect(takeGain(sine(0.001))).toBe(12))
})

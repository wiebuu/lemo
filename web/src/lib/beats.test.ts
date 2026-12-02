import { describe, expect, it } from 'vitest'
import { beatAt, trackBeats } from './beats'

const SR = 8000
/** a kick (a low thump) at each of these times, over a quiet drone */
function song(times: number[], secs: number) {
  const x = new Float32Array(SR * secs)
  for (let i = 0; i < x.length; i++) x[i] = 0.02 * Math.sin((2 * Math.PI * 300 * i) / SR)
  for (const t of times) for (let i = 0; i < SR * 0.12 && t * SR + i < x.length; i++) x[Math.round(t * SR) + i] += 0.7 * Math.exp(-i / (SR * 0.03)) * Math.sin((2 * Math.PI * 70 * i) / SR)
  return x
}
const worst = (beats: Float32Array, times: number[]) => Math.max(...times.slice(2, -2).map((t) => Math.min(...beats.map((b) => Math.abs(b - t)))))

describe('beats found in the audio', () => {
  it('lands on every kick, even with the saved tempo a little wrong', () => {
    const times = Array.from({ length: 110 }, (_, k) => 0.37 + (k * 60) / 117) // really 117 bpm
    expect(worst(trackBeats(song(times, 60), SR, 117.45), times)).toBeLessThan(0.025)
    expect(worst(trackBeats(song(times, 60), SR, 112), times)).toBeLessThan(0.025)
  })
  it('follows a song that slowly speeds up', () => {
    const times: number[] = []
    for (let t = 0.5, k = 0; t < 58; k++) times.push((t += 60 / (96 + k * 0.08)))
    expect(worst(trackBeats(song(times, 60), SR, 100), times)).toBeLessThan(0.035)
  })
  it('keeps time through a bar without drums', () => {
    const all = Array.from({ length: 100 }, (_, k) => 0.4 + k * 0.5)
    const played = all.filter((_, k) => k < 40 || k > 47)
    expect(worst(trackBeats(song(played, 52), SR, 120), all.slice(0, 98))).toBeLessThan(0.06)
  })
  it('too little to go on: nothing', () => {
    expect(trackBeats(new Float32Array(SR), SR, 120).length).toBe(0)
    expect(trackBeats(new Float32Array(SR * 20), SR, 0).length).toBe(0)
  })
  it('the beat playing at a time', () => {
    const b = Float32Array.from([1, 2, 3])
    expect([beatAt(b, 0.5), beatAt(b, 1), beatAt(b, 2.9), beatAt(b, 10)]).toEqual([-1, 0, 1, 2])
  })
})

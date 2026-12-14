import { describe, expect, it } from 'vitest'
import { InputGain } from './gain'

/** n hops of a mic that hears `room` between phrases and `voice` while singing. */
function run(g: InputGain, room: number, voice: number, seconds: number) {
  for (let i = 0; i < seconds * 94; i++) g.update(Math.floor(i / 94) % 2 === 0 ? voice : room)
  return g.gain
}

describe('input gain for a quiet microphone', () => {
  it('leaves a healthy voice alone', () => {
    expect(run(new InputGain(), 0.001, 0.08, 20)).toBeCloseTo(1, 1)
  })

  it('lifts a quiet voice in a quiet room', () => {
    const g = run(new InputGain(), 0.0004, 0.01, 20)
    expect(g).toBeGreaterThan(3.5)
    expect(g).toBeLessThanOrEqual(16)
  })

  it('does not lift a noisy room into something that looks like singing', () => {
    const g = new InputGain()
    run(g, 0.008, 0.015, 40)
    expect(g.gain * 0.008).toBeLessThanOrEqual(0.032) // the room, lifted, stays under the ceiling
  })

  it('nothing happens in silence', () => {
    expect(run(new InputGain(), 0.0002, 0.0003, 10)).toBe(1)
  })

  it('comes back down when the singer gets loud', () => {
    const g = new InputGain()
    run(g, 0.0004, 0.01, 20)
    const high = g.gain
    run(g, 0.0004, 0.1, 30)
    expect(g.gain).toBeLessThan(high)
  })
})

import { describe, expect, it } from 'vitest'
import { STUDIO_DEFAULT, studioSound, voiceTail } from './studioSound'

const SR = 16000
/** eight sung notes with gaps; after each, a tail starting `tail` dB down and dying at `decay` dB/s */
function phrases(tail: number | null, decay = 30): Float32Array {
  const x = new Float32Array(SR * 12)
  let seed = 3
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
  for (let k = 0; k < 8; k++) {
    const a = Math.floor((0.3 + k * 1.4) * SR), b = a + Math.floor(0.7 * SR)
    for (let i = a; i < b; i++) x[i] = 0.2 * Math.sin((2 * Math.PI * 220 * i) / SR)
    if (tail !== null) for (let i = b; i < b + 0.6 * SR; i++) x[i] = rnd() * 0.245 * 10 ** ((tail - (decay * (i - b)) / SR) / 20)
  }
  return x
}

describe('how the original’s voice rings on', () => {
  it('a wetter original gets more reverb', () => {
    const wet = studioSound(phrases(-4), SR), dry = studioSound(phrases(-34), SR)
    expect(wet.reverb).toBeGreaterThan(dry.reverb + 0.3)
    expect(voiceTail(phrases(-4), SR)!.tailDb).toBeGreaterThan(-16)
  })
  it('a slower fade means a bigger room', () => {
    expect(studioSound(phrases(-16, 22), SR).room).toBeGreaterThan(studioSound(phrases(-16, 55), SR).room + 0.6)
  })
  it('a bone-dry voice stays nearly dry', () => expect(studioSound(phrases(null), SR).reverb).toBe(0.12))
  it('never a swamp', () => expect(studioSound(phrases(6), SR).reverb).toBeLessThanOrEqual(0.6))
  it('nothing to judge: a gentle studio', () => {
    expect(studioSound(null, SR)).toEqual(STUDIO_DEFAULT)
    expect(studioSound(new Float32Array(SR * 10), SR)).toEqual(STUDIO_DEFAULT)
  })
})

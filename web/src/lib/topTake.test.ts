import { describe, expect, it } from 'vitest'
import { packFrames, placeOn, unpackFrames, wavOf } from './topTake'
import { levelOf } from '../components/levels'

describe('a place on today’s boards', () => {
  const e = (id: string, score: number, toleranceCents: number | null, songId = 's', mine = false) => ({ id, score, toleranceCents, songId, mine })
  const board = [e('a', 0.9, 100), e('b', 0.8, 50), e('c', 0.7, 25), e('d', 0.6, null), e('me', 0.5, 50, 'song', true)]
  it('counts only takes of the same difficulty', () => {
    expect(placeOn(board, levelOf, { id: 'd', score: 0.6, songId: 's', toleranceCents: 50 })).toBe(2)
    expect(placeOn(board, levelOf, { id: 'c', score: 0.7, songId: 's', toleranceCents: 25 })).toBe(1)
  })
  it('a new score lands under the better ones, and takes the place of your earlier take', () => {
    expect(placeOn(board, levelOf, { score: 0.4, songId: 'song', toleranceCents: 50 })).toBe(3)
    expect(placeOn(board, levelOf, { score: 0.4, songId: 'other', toleranceCents: 50 })).toBe(4)
    expect(placeOn(board, levelOf, { score: 0.1, songId: 's', toleranceCents: 25 })).toBe(2)
  })
})

describe('top takes', () => {
  it('packs the pitch line and gets it back', () => {
    const frames = [
      { t: 1.23456, midi: 60.123, clarity: 0.876, level: -20.04 },
      { t: 1.24456, midi: null, clarity: 0.1 },
    ]
    const back = unpackFrames(JSON.parse(JSON.stringify(packFrames(frames))))
    expect(back).toEqual([
      { t: 1.235, midi: 60.12, clarity: 0.88, level: -20 },
      { t: 1.245, midi: null, clarity: 0.1 },
    ])
  })

  it('makes a 16-bit WAV at the lower rate', async () => {
    const s = new Float32Array(48000).fill(0.5)
    const wav = wavOf(s, 48000, 22050)
    const buf = new DataView(await wav.arrayBuffer())
    expect(String.fromCharCode(buf.getUint8(0), buf.getUint8(1), buf.getUint8(2), buf.getUint8(3))).toBe('RIFF')
    expect(buf.getUint32(24, true)).toBe(22050)
    expect(buf.getUint32(40, true)).toBe(22050 * 2) // one second
    expect(buf.getInt16(44 + 1000, true)).toBe(Math.round(0.5 * 32767))
  })
})

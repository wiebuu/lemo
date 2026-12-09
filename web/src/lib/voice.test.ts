import { describe, expect, it } from 'vitest'
import { bestSongs, homeFor, rangeFrom, songFit, voiceType } from './voice'

const baritone = { low: 43, high: 64, mid: 52 } // G2 – E4
const soprano = { low: 60, high: 81, mid: 70 } // C4 – A5

describe('voice', () => {
  it('names the voice type from where it sits', () => {
    expect(voiceType(baritone).id).toBe('baritone')
    expect(voiceType(soprano).id).toBe('soprano')
    expect(voiceType({ low: 40, high: 58, mid: 47 }).id).toBe('bass')
    expect(voiceType({ low: 55, high: 74, mid: 64 }).id).toBe('mezzo')
  })

  it('a song inside your range fits; one above it does not', () => {
    expect(songFit(baritone, [47, 60, 53]).score).toBeGreaterThan(90)
    expect(songFit(baritone, [47, 60, 53]).shift).toBe(0)
    const high = songFit(baritone, [55, 70, 62])
    expect(high.score < 60 || high.shift === -12).toBe(true)
  })

  it('a woman’s song can fit a man an octave down', () => {
    const f = songFit(baritone, [57, 74, 65])
    expect(f.shift).toBe(-12)
    expect(f.score).toBeGreaterThan(70)
  })

  it('best songs first, songs without a range left out', () => {
    const songs = [
      { id: 'a', range: [55, 72, 63] as [number, number, number] },
      { id: 'b', range: [46, 61, 52] as [number, number, number] },
      { id: 'c', range: null },
    ]
    expect(bestSongs(baritone, songs, 0).map((s) => s.id)).toEqual(['b', 'a'])
  })

  it('the course home note sits low with the octave above in reach', () => {
    const h = homeFor(baritone)
    expect(h).toBeGreaterThanOrEqual(baritone.low)
    expect(h + 12).toBeLessThanOrEqual(baritone.high)
  })

  it('a test result from the notes sung back', () => {
    const r = rangeFrom(52, [50, 48, 46, 54, 56, 58, 60])
    expect([r.low, r.high]).toEqual([46, 60])
    expect(r.mid).toBeGreaterThan(r.low)
    expect(r.mid).toBeLessThan(r.high)
    expect(rangeFrom(50, []).high).toBeGreaterThan(50) // nothing sung back: still a usable range
  })
})

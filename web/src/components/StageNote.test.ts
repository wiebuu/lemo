import { describe, expect, it } from 'vitest'
import { singingFrom } from './StageNote'

const at = (...t: number[]) => t.map((startTime) => ({ startTime }))
const line = (start: number | null) => ({ start })

describe('singingFrom', () => {
  it('goes by the words when only a stray hum comes before them', () => {
    expect(singingFrom(at(13, 20, 21, 22), [line(20)])).toBe(20)
  })
  it('goes by the first note when there is real singing before the words', () => {
    expect(singingFrom(at(5, 6, 7, 8, 9, 20), [line(20)])).toBe(5)
  })
  it('uses whichever there is', () => {
    expect(singingFrom(at(4), [])).toBe(4)
    expect(singingFrom([], [line(null), line(9)])).toBe(9)
    expect(singingFrom([], [])).toBeNull()
  })
})

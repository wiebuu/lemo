import { describe, expect, it } from 'vitest'
import type { Evaluation } from './evaluation'
import { withScoreChange } from './scoreChange'
import { parseAdminView } from './adminView'

const ev = {
  overall: { score: 0.82, weights: {} },
  metrics: { shape: { score: 0.9, note: '', details: {} }, rhythm: { score: 0.7, note: '', details: {} } },
} as unknown as Evaluation
const meta = { from: 0, to: 60, start: 0, keyOffset: 0 }

describe('a score changed by Lemody', () => {
  it('shows the stored score and the parts Lemody changed, up or down', () => {
    const r = withScoreChange(ev, { score: 0.5, meta: { ...meta, adjusted: { original: 0.82, at: 1, parts: ['shape', 'rhythm'] }, scores: { overall: 0.5, shape: 0.4, rhythm: 0.95, harmony: 0.1 } } })
    expect(r.overall.score).toBe(0.5)
    expect(r.metrics.shape.score).toBe(0.4)
    expect(r.metrics.rhythm.score).toBe(0.95)
    expect(r.metrics.harmony).toBeUndefined() // not lowered: as the pitch line gives it
  })
  it('leaves an unchanged take alone', () => {
    expect(withScoreChange(ev, { score: 0.1, meta })).toBe(ev)
  })
})

describe('admin view link', () => {
  it('needs a take id and a well-formed key', () => {
    expect(parseAdminView('?adminTake=abcd1234&adminKey=1796112440.' + 'a'.repeat(32))).toEqual({ take: 'abcd1234', key: '1796112440.' + 'a'.repeat(32) })
    expect(parseAdminView('?adminTake=abcd1234')).toBeNull()
    expect(parseAdminView('?adminTake=../x&adminKey=1796112440.' + 'a'.repeat(32))).toBeNull()
    expect(parseAdminView('?adminTake=abcd1234&adminKey=nope')).toBeNull()
  })
})

import type { TopTake } from '../api/analyzer'
import type { Evaluation } from './evaluation'

/** A take whose score Lemody changed shows that score (and any part it lowered), not the one its pitch line gives. */
export function withScoreChange(ev: Evaluation, t: Pick<TopTake, 'score' | 'meta'>): Evaluation {
  if (!t.meta.adjusted) return ev
  const metrics = { ...ev.metrics }
  const lowered = new Set(t.meta.adjusted.parts ?? [])
  for (const [k, v] of Object.entries(t.meta.scores ?? {})) {
    if (!lowered.has(k)) continue
    const key = k as keyof typeof metrics
    const m = metrics[key]
    if (m && typeof v === 'number' && (m.score === null || v < m.score)) metrics[key] = { ...m, score: v }
  }
  return { ...ev, metrics, overall: { ...ev.overall, score: t.score } }
}

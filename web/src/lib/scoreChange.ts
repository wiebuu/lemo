import type { TopTake } from '../api/analyzer'
import type { Evaluation } from './evaluation'

/**
 * An opened take shows the scores stored with it: exactly what its singer saw and what the
 * leaderboard says (or what Lemody changed them to). Scoring its pitch line again can come out a
 * little different, as the song's lyrics (which decide the notes that count) may have changed since.
 */
export function withScoreChange(ev: Evaluation, t: Pick<TopTake, 'score' | 'meta'>): Evaluation {
  if (!t.meta.adjusted && !t.meta.scores) return ev // an old take: only its pitch line to go by
  const metrics = { ...ev.metrics }
  for (const [k, v] of Object.entries(t.meta.scores ?? {})) {
    const key = k as keyof typeof metrics
    const m = metrics[key]
    if (m && typeof v === 'number') metrics[key] = { ...m, score: v }
  }
  return { ...ev, metrics, overall: { ...ev.overall, score: t.score } }
}

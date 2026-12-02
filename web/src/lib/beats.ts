// Where the beats really are, found in the song's own audio. The saved tempo is one
// rounded number for the whole song, so a grid built from it slides away from the
// music (often by a fifth of a beat or more). Here the places where sound suddenly
// arrives (above all in the low end: kick, bass) are measured every 10 ms, and a chain
// of beats about one period apart is laid through the strongest of them — it follows
// the song if it speeds up or slows down. Takes well under a second for a whole song.

export const HOP = 0.01

/** How much sound arrives in each 10 ms (low end counted most), scaled to its own spread. */
export function onsetEnvelope(x: Float32Array, sampleRate: number): Float32Array {
  const n = Math.round(HOP * sampleRate)
  const frames = Math.floor(x.length / n)
  const out = new Float32Array(frames)
  const a = Math.exp((-2 * Math.PI * 150) / sampleRate) // low end: below ~150 Hz
  let l1 = 0, l2 = 0, prev = 0, wasLow = 0, wasTop = 0
  for (let f = 0; f < frames; f++) {
    let low = 0, top = 0
    for (let i = f * n, e = i + n; i < e; i++) {
      const v = x[i]
      l1 = v + a * (l1 - v)
      l2 = l1 + a * (l2 - l1)
      low += l2 * l2
      const d = v - prev // the crack of drums and strums: what changes fastest
      prev = v
      top += d * d
    }
    const L = Math.log1p((1000 * low) / n), T = Math.log1p((1000 * top) / n)
    if (f) out[f] = 1.5 * Math.max(0, L - wasLow) + Math.max(0, T - wasTop)
    wasLow = L
    wasTop = T
  }
  let s = 0
  for (let f = 0; f < frames; f++) s += out[f] * out[f]
  const rms = Math.sqrt(s / Math.max(1, frames)) || 1
  for (let f = 0; f < frames; f++) out[f] /= rms
  return out
}

/** The beat period (in frames) near the saved tempo that the audio itself repeats at. */
export function beatPeriod(odf: Float32Array, bpmHint: number): number {
  const guess = 60 / bpmHint / HOP
  const corr = (lag: number) => {
    let s = 0
    for (let i = lag; i < odf.length; i++) s += odf[i] * odf[i - lag]
    return s / Math.max(1, odf.length - lag)
  }
  // measured over eight beats: eight times finer than one
  const lo = Math.floor(guess * 8 * 0.92), hi = Math.ceil(guess * 8 * 1.08)
  let best = Math.round(guess * 8), top = -1
  for (let lag = lo; lag <= hi; lag++) {
    const c = corr(lag)
    if (c > top) {
      top = c
      best = lag
    }
  }
  return best / 8
}

/** Beat times (s) through the song, or an empty list when there's nothing to follow. */
export function trackBeats(x: Float32Array, sampleRate: number, bpmHint: number): Float32Array {
  if (!(bpmHint > 30 && bpmHint < 300) || x.length < sampleRate * 8) return new Float32Array(0)
  const odf = onsetEnvelope(x, sampleRate)
  const P = beatPeriod(odf, bpmHint)
  const N = odf.length
  const score = new Float32Array(N)
  const from = new Int32Array(N).fill(-1)
  const near = Math.round(P * 0.6), far = Math.round(P * 1.7)
  // how much a gap that isn't one period costs
  const cost = new Float32Array(far + 1)
  for (let d = near; d <= far; d++) cost[d] = 120 * Math.log(d / P) ** 2
  for (let i = 0; i < N; i++) {
    let best = 0, at = -1
    for (let d = near; d <= far && d <= i; d++) {
      const v = score[i - d] - cost[d]
      if (v > best) {
        best = v
        at = i - d
      }
    }
    score[i] = odf[i] + best
    from[i] = at
  }
  let end = N - 1
  for (let i = Math.max(0, N - Math.round(P * 2)); i < N; i++) if (score[i] > score[end]) end = i
  const out: number[] = []
  for (let i = end; i >= 0; i = from[i]) out.push(i * HOP)
  return Float32Array.from(out.reverse())
}

/** The number of the beat playing at time t (0 for the first), or -1 before it. */
export function beatAt(beats: Float32Array, t: number): number {
  let lo = 0, hi = beats.length - 1, ans = -1
  while (lo <= hi) {
    const m = (lo + hi) >> 1
    if (beats[m] <= t) {
      ans = m
      lo = m + 1
    } else hi = m - 1
  }
  return ans
}

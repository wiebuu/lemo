// Slow a song down or speed it up without changing its pitch, right here in the browser.
// The sound is cut into short overlapping grains which are laid down closer together
// (faster) or further apart (slower); each grain is nudged by a few milliseconds to
// where it continues the one before most smoothly, so the waves don't cancel (WSOLA).

const GRAIN = 0.06 // s
const SEARCH = 0.012 // s either way

/**
 * `channels` at `speed` × (0.5 = half speed, twice as long). All channels move together,
 * so stereo stays put. `progress` is called now and then with 0..1.
 */
export function timeStretch(channels: Float32Array[], sampleRate: number, speed: number, progress?: (f: number) => void): Float32Array[] {
  const len = channels[0]?.length ?? 0
  const outLen = Math.round(len / speed)
  const out = channels.map(() => new Float32Array(outLen))
  const H = Math.round((sampleRate * GRAIN) / 2)
  const N = 2 * H
  if (!len || speed === 1 || len <= N) {
    channels.forEach((c, i) => out[i].set(c.subarray(0, outLen)))
    return out
  }
  const win = new Float32Array(N)
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N) // halves add up to 1
  let mono = channels[0]
  if (channels.length > 1) {
    mono = new Float32Array(len)
    for (const c of channels) for (let i = 0; i < len; i++) mono[i] += c[i] / channels.length
  }
  const S = Math.round(sampleRate * SEARCH)
  const last = len - N
  // how well the grain at `a` carries on from `b` (every 4th sample is enough to tell)
  const match = (a: number, b: number) => {
    let dot = 0, energy = 1e-9
    for (let i = 0; i < H; i += 4) {
      dot += mono[a + i] * mono[b + i]
      energy += mono[a + i] * mono[a + i]
    }
    return dot / Math.sqrt(energy)
  }
  let prev = 0
  for (let k = 0, o = 0; o < outLen; k++, o += H) {
    let pos = 0
    if (k) {
      const ideal = Math.min(last, Math.round(o * speed))
      const carryOn = Math.min(last, prev + H)
      const lo = Math.max(0, ideal - S), hi = Math.min(last, ideal + S)
      let best = ideal, top = -Infinity
      for (let p = lo; p <= hi; p += 4) {
        const v = match(p, carryOn)
        if (v > top) {
          top = v
          best = p
        }
      }
      for (let p = Math.max(lo, best - 3), e = Math.min(hi, best + 3); p <= e; p++) {
        const v = match(p, carryOn)
        if (v > top) {
          top = v
          best = p
        }
      }
      pos = best
    }
    const n = Math.min(N, outLen - o)
    for (let c = 0; c < channels.length; c++) {
      const src = channels[c], dst = out[c]
      for (let i = 0; i < n; i++) dst[o + i] += src[pos + i] * (!k && i < H ? 1 : win[i])
    }
    prev = pos
    if (progress && !(k % 400)) progress(o / outLen)
  }
  progress?.(1)
  return out
}

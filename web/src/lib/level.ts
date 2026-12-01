// Your take, levelled for listening back. The microphone is recorded raw (no automatic
// gain: it would bend the pitch tracking), so a take is often much quieter (or louder)
// than the song it's played with. Here the sung parts are brought to the original
// singer's own loudness over the same stretch of the song — a gentle push up or pull
// down, one steady gain for the whole take (no pumping), and the loudest moments are
// softly rounded off so nothing clips or crackles. Scoring never uses this.

const TARGET_RMS = 0.12 // ≈ -18 dBFS while singing, when the original's loudness isn't known
const MAX_GAIN = 12 // ≈ +22 dB: enough for a quiet laptop mic, not so much it's all noise
const MIN_GAIN = 0.4 // ≈ -8 dB: a take sung right into the mic is pulled down, never squashed
const FRAME = 1024

/**
 * How loud the sung parts are (RMS of the loudest third of the frames: the silences between
 * phrases don't pull it down). `stride` reads every n-th sample: just as accurate for a
 * level, and much quicker on a long song.
 */
export function sungLevel(samples: Float32Array, stride = 1): number {
  const levels: number[] = []
  for (let i = 0; i + FRAME <= samples.length; i += FRAME) {
    let s = 0, n = 0
    for (let j = i; j < i + FRAME; j += stride) {
      s += samples[j] * samples[j]
      n++
    }
    levels.push(Math.sqrt(s / n))
  }
  if (!levels.length) return 0
  levels.sort((a, b) => a - b)
  const sung = levels.slice(Math.floor((levels.length * 2) / 3))
  return Math.sqrt(sung.reduce((a, x) => a + x * x, 0) / sung.length)
}

/** The gain that brings the sung parts to `target` (the original singer's level, or a steady default). */
export function takeGain(samples: Float32Array, target = TARGET_RMS): number {
  const rms = sungLevel(samples)
  if (rms < 1e-4) return 1 // silence: nothing to bring up
  // a sensible singing level whatever the song: up to ≈ -15 dBFS, leaving room for the peaks
  // (a mastered vocal stem can be louder; matching that exactly would push the take into the limiter)
  const t = Math.min(0.18, Math.max(0.04, target))
  return Math.max(MIN_GAIN, Math.min(MAX_GAIN, t / rms))
}

/** A levelled copy of the take; peaks are rounded off smoothly instead of clipping. */
export function levelTake(samples: Float32Array, target = TARGET_RMS): Float32Array {
  const g = takeGain(samples, target)
  const out = new Float32Array(samples.length)
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i] * g
    // linear up to 0.8, then a soft knee that levels off at 0.98 (never clips)
    const a = Math.abs(x)
    out[i] = a <= 0.8 ? x : Math.sign(x) * (0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18))
  }
  return out
}

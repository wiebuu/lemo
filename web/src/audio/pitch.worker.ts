// Web Worker: sliding 2048-sample window, YIN + tracker every 512-sample hop
// (~94 analyses/s at 48 kHz). Runs regardless of tab visibility or render rate.

import { InputGain } from '../lib/pitch/gain'
import { PitchTracker } from '../lib/pitch/tracker'
import { rms, yin } from '../lib/pitch/yin'

const WINDOW = 2048
let sampleRate = 48000
const win = new Float32Array(WINDOW)
const scratch = new Float32Array(WINDOW)
const tracker = new PitchTracker()
const gainer = new InputGain()
const lifted = new Float32Array(WINDOW)

export interface WorkerReading {
  ctxTime: number
  level: number
  midi: number | null
  clarity: number
  kind: 'silence' | 'noise' | 'voiced'
  /** how much the pitch detector's input was lifted for a quiet microphone (1 = not at all) */
  boost?: number
}

self.onmessage = (e: MessageEvent) => {
  const d = e.data
  if (d.type === 'init') {
    sampleRate = d.sampleRate
    tracker.reset()
    gainer.reset()
    win.fill(0)
    const port: MessagePort = d.port
    port.onmessage = (m: MessageEvent<{ samples: Float32Array; endFrame: number }>) => {
      const { samples, endFrame } = m.data
      win.copyWithin(0, samples.length)
      win.set(samples, WINDOW - samples.length)
      const level = rms(win) // the real level: what the alerts and the dynamics score look at
      // the detector listens to a quiet microphone lifted to a workable level
      const boost = gainer.update(level)
      let heard = win
      if (boost > 1.05) {
        for (let i = 0; i < WINDOW; i++) lifted[i] = win[i] * boost
        heard = lifted
      }
      const est = level * boost > 0.004 ? yin(heard, { sampleRate }, scratch) : null
      const p = tracker.push(est, level * boost)
      const reading: WorkerReading = {
        ctxTime: (endFrame - WINDOW / 2) / sampleRate,
        level,
        boost,
        midi: p.midi,
        clarity: p.clarity,
        kind: p.kind,
      }
      ;(self as unknown as Worker).postMessage(reading)
    }
  } else if (d.type === 'reset') {
    tracker.reset()
    gainer.reset()
  }
}

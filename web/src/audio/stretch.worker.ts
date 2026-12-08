// Stretches one stem off the main thread (see lib/stretch.ts).
import { timeStretch } from '../lib/stretch'

export interface StretchIn { channels: Float32Array[]; sampleRate: number; speed: number }
export type StretchOut = { type: 'progress'; value: number } | { type: 'done'; channels: Float32Array[] }

self.onmessage = (e: MessageEvent<StretchIn>) => {
  const { channels, sampleRate, speed } = e.data
  const out = timeStretch(channels, sampleRate, speed, (value) => self.postMessage({ type: 'progress', value } satisfies StretchOut))
  ;(self as unknown as Worker).postMessage({ type: 'done', channels: out } satisfies StretchOut, out.map((c) => c.buffer))
}

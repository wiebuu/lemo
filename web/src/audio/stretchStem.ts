import type { StretchIn, StretchOut } from './stretch.worker'
import { wholeTrack, type StemTrack } from './stream'

const aborted = () => new DOMException('aborted', 'AbortError')

/** Wait until a stem has arrived in full. */
export function allOf(track: StemTrack, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(aborted())
    if (track.done) return resolve()
    const stop = () => (off(), reject(aborted()))
    const off = track.subscribe(() => track.done && (off(), signal.removeEventListener('abort', stop), resolve()))
    signal.addEventListener('abort', stop, { once: true })
  })
}

/** The stem at another speed, same pitch. `mono` halves the memory (the singer's voice). */
export function stretchStem(ctx: BaseAudioContext, buffer: AudioBuffer, speed: number, mono: boolean, signal: AbortSignal, progress: (f: number) => void): Promise<StemTrack> {
  const channels = Array.from({ length: mono ? 1 : buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c).slice())
  if (mono) {
    for (let c = 1; c < buffer.numberOfChannels; c++) {
      const d = buffer.getChannelData(c)
      for (let i = 0; i < d.length; i++) channels[0][i] += d[i]
    }
    if (buffer.numberOfChannels > 1) for (let i = 0; i < channels[0].length; i++) channels[0][i] /= buffer.numberOfChannels
  }
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(aborted())
    const worker = new Worker(new URL('./stretch.worker.ts', import.meta.url), { type: 'module' })
    const end = () => (worker.terminate(), signal.removeEventListener('abort', stop))
    const stop = () => (end(), reject(aborted()))
    signal.addEventListener('abort', stop, { once: true })
    worker.onerror = () => (end(), reject(new Error('This device couldn’t change the speed.')))
    worker.onmessage = (e: MessageEvent<StretchOut>) => {
      if (e.data.type === 'progress') return progress(e.data.value)
      end()
      try {
        const out = ctx.createBuffer(e.data.channels.length, e.data.channels[0].length, buffer.sampleRate)
        e.data.channels.forEach((d, c) => out.copyToChannel(d as Float32Array<ArrayBuffer>, c))
        resolve(wholeTrack(out))
      } catch {
        reject(new Error('Not enough memory on this device for that speed.'))
      }
    }
    worker.postMessage({ channels, sampleRate: buffer.sampleRate, speed } satisfies StretchIn, channels.map((c) => c.buffer))
  })
}

// The effects your voice goes through when you listen back to a take: tone (a tilt
// EQ), echo and reverb — live audio nodes, so every change is heard instantly.
// (Pitch and "tune" re-render the take itself: lib/voiceFx.ts.)

import type { VoiceFx } from '../lib/voiceFx'

export class VoiceChain {
  readonly input: GainNode
  private low: BiquadFilterNode
  private high: BiquadFilterNode
  private echoSend: GainNode
  private echoDelay: DelayNode
  private echoFeedback: GainNode
  private reverbSend: GainNode
  private reverb: ConvolverNode
  private ctx: BaseAudioContext
  // studio polish: cut rumble, even out loud and soft, add clarity (only in the path when used)
  private cut: BiquadFilterNode
  private comp: DynamicsCompressorNode
  private presence: BiquadFilterNode
  private trim: GainNode
  private polished = false
  private roomSecs = 2.2

  constructor(ctx: BaseAudioContext, out: AudioNode) {
    this.ctx = ctx
    this.input = ctx.createGain()
    this.low = ctx.createBiquadFilter()
    this.low.type = 'lowshelf'
    this.low.frequency.value = 250
    this.high = ctx.createBiquadFilter()
    this.high.type = 'highshelf'
    this.high.frequency.value = 3000
    this.input.connect(this.low).connect(this.high)
    this.high.connect(out) // dry
    this.cut = ctx.createBiquadFilter()
    this.cut.type = 'highpass'
    this.cut.frequency.value = 90
    this.comp = ctx.createDynamicsCompressor()
    this.comp.threshold.value = -22
    this.comp.knee.value = 10
    this.comp.ratio.value = 3
    this.comp.attack.value = 0.008
    this.comp.release.value = 0.2
    this.presence = ctx.createBiquadFilter()
    this.presence.type = 'peaking'
    this.presence.frequency.value = 3800
    this.presence.Q.value = 0.8
    this.trim = ctx.createGain()
    this.trim.gain.value = 0.62 // the compressor adds its own make-up gain: keep the voice as loud as before
    this.cut.connect(this.comp).connect(this.presence).connect(this.trim)

    // echo: a quarter-ish second, a few repeats
    this.echoSend = ctx.createGain()
    this.echoDelay = ctx.createDelay(1)
    this.echoDelay.delayTime.value = 0.27
    this.echoFeedback = ctx.createGain()
    const echoTone = ctx.createBiquadFilter() // each repeat a little darker, like a real echo
    echoTone.type = 'lowpass'
    echoTone.frequency.value = 3500
    this.high.connect(this.echoSend).connect(this.echoDelay).connect(echoTone)
    echoTone.connect(this.echoFeedback).connect(this.echoDelay)
    echoTone.connect(out)

    // reverb: a generated room (decaying noise), no files to load
    this.reverbSend = ctx.createGain()
    this.reverb = ctx.createConvolver()
    this.reverb.buffer = room(ctx, 2.2)
    this.high.connect(this.reverbSend).connect(this.reverb).connect(out)
    this.set({ echo: 0, reverb: 0, tone: 0, polish: 0, room: 2.2 })
  }

  set(fx: Pick<VoiceFx, 'echo' | 'reverb' | 'tone' | 'polish' | 'room'>) {
    if (fx.polish > 0 !== this.polished) {
      this.polished = fx.polish > 0
      this.input.disconnect()
      this.trim.disconnect()
      if (this.polished) {
        this.input.connect(this.cut)
        this.trim.connect(this.low)
      } else this.input.connect(this.low)
    }
    if (fx.room !== this.roomSecs) {
      this.roomSecs = fx.room
      this.reverb.buffer = room(this.ctx, fx.room)
    }
    const t = this.ctx.currentTime
    const glide = (p: AudioParam, v: number) => p.setTargetAtTime(v, t, 0.03)
    glide(this.presence.gain, fx.polish * 4)
    glide(this.echoSend.gain, fx.echo * 0.6)
    glide(this.echoFeedback.gain, fx.echo * 0.45)
    glide(this.reverbSend.gain, fx.reverb * 0.9)
    // tone: warm = more low end, less top; bright = the other way round
    glide(this.low.gain, -fx.tone * 6)
    glide(this.high.gain, fx.tone * 8)
  }
}

/** Stereo impulse response of a room: decaying noise with a soft start. */
function room(ctx: BaseAudioContext, secs: number): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * secs)
  const buf = ctx.createBuffer(2, n, ctx.sampleRate)
  let seed = 7
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c)
    for (let i = 0; i < n; i++) {
      const tt = i / ctx.sampleRate
      d[i] = rand() * Math.exp((-tt * 7) / secs) * Math.min(1, tt / 0.01) * 0.6
    }
  }
  return buf
}

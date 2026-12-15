// Sample-accurate playback of backing + guide (lead vocal) stems on one
// AudioContext clock. Speed / transpose are handled by loading a *rendered
// variant* of the stems (synth re-render for the demo, Rubber Band on the
// analyzer for real songs) — never by resampling, so pitch and timing stay true.

import { clampSeek, ctxTimeFor, loopJump, songTimeAt, type ClockAnchor, type LoopRegion } from '../lib/timeline'
import { VoiceChain } from './voiceChain'
import { allOf, stretchStem } from './stretchStem'
import { setAudioSession } from './mic'
import { wholeTrack, type StemTrack } from './stream'
import { sungLevel } from '../lib/level'

/** A source's stems: whole buffers, or tracks still filling in (see stream.ts). */
export interface StemSet {
  backing: AudioBuffer | StemTrack
  guide?: AudioBuffer | StemTrack
}

interface Stems {
  backing: StemTrack
  guide?: StemTrack
}

const asTrack = (x: AudioBuffer | StemTrack): StemTrack => (x instanceof AudioBuffer ? wholeTrack(x) : x)

/** Playback waits for at least this much audio ahead before starting again after a stall. */
const RESUME_AHEAD = 3

export interface AudioSource {
  duration: number
  hasGuide: boolean
  canSpeed: boolean
  canTranspose: boolean
  /** Stop anything still downloading: the song is being left. */
  dispose?: () => void
  /** Render/fetch stems for this speed + transpose. */
  load(ctx: BaseAudioContext, speed: number, semitones: number, signal: AbortSignal): Promise<StemSet>
}

/**
 * The song's sound from somewhere else (the song's own YouTube player, see embed.ts). The
 * engine then plays no music of its own: it runs a silent clock that follows the player.
 */
export interface MediaLink {
  kick(t: number, rate: number, play?: boolean): void
  started(): Promise<number | null>
  pause(): void
  seek(t: number): void
  rate(r: number): void
  volume(v: number): void
  drift(engineTime: number): number | null
  settled(): void
  stalled: boolean
  failed: boolean
  onStall: (() => void) | null
  onResume: (() => void) | null
}

type Listener = () => void

export class PlaybackEngine {
  readonly ctx: AudioContext
  private backingGain: GainNode
  private guideGain: GainNode
  private metroGain: GainNode
  private voiceGain: GainNode
  /** Everything is summed here and rounded off softly before the speakers (see softClip). */
  private master: GainNode
  /** What each bus should be set to (re-applied whenever playing starts). */
  private vol = { backing: 1, guide: 1, metronome: 0.35, voice: 1 }
  /** Listens to the music (for the disco lights' beat): never routed to the speakers. */
  private musicTap: AnalyserNode
  private tapData: Uint8Array<ArrayBuffer> | null = null
  /** The singer's own recorded take, placed on the song timeline (replay mode). */
  private voice: { buffer: AudioBuffer; start: number } | null = null
  private voiceNode: { src: AudioBufferSourceNode; gain: GainNode } | null = null
  /** Echo, reverb and tone on your voice when you listen back (results screen). */
  readonly voiceChain: VoiceChain
  private nodes: AudioBufferSourceNode[] = []
  /** The stems' players, each with its own gain (for a seamless hand-over as more audio arrives). */
  private stemNodes: { src: AudioBufferSourceNode; gain: GainNode }[] = []
  /** The stems' players were started with audio up to here (buffer seconds). */
  private armedUntil = 0
  /** Playing, but waiting for more of the song to arrive (YouTube's spinner). */
  buffering = false
  private unwatch: (() => void) | null = null
  private lastLoadedEmit = 0
  private anchor: ClockAnchor | null = null
  private pausedAt = 0
  private stems: Stems | null = null
  private source: AudioSource | null = null
  private variants = new Map<string, Stems>()
  private loadAbort: AbortController | null = null
  private listeners = new Set<Listener>()
  private nextBeat = -1

  speed = 1
  semitones = 0
  loop: LoopRegion | null = null
  /** Results mode: playback and seeking stay inside this section (the part that was sung). */
  window: { start: number; end: number } | null = null
  metronome = false
  tempo: number | null = null
  firstBeat = 0
  beatsPerBar = 4
  duration = 0
  /** Emitted when the loop wraps or a seek happens (used to split takes). */
  onDiscontinuity: (() => void) | null = null
  onEnded: (() => void) | null = null
  /** The sound stopped and only a tap can bring it back (shown as a note). */
  onSilenced: (() => void) | null = null
  /** The song can't go on: its download broke and couldn't be picked up again. */
  onFailed: ((message: string) => void) | null = null
  private failed = false
  /** the song's sound comes from this player (the engine's own clock is silent) */
  link: MediaLink | null = null
  private startToken = 0
  private stallHold = false
  /** A play() is waiting for the audio to wake up: a second tap must not start a second copy. */
  private starting = false

  constructor() {
    setAudioSession('playback') // music: full quality, and it plays even with an iPhone on silent
    this.ctx = new AudioContext({ latencyHint: 'interactive' })
    this.backingGain = this.ctx.createGain()
    this.guideGain = this.ctx.createGain()
    this.metroGain = this.ctx.createGain()
    this.metroGain.gain.value = 0.35
    this.voiceGain = this.ctx.createGain()
    // the stems and your voice add up: where that goes past full scale it would crackle, so
    // the sum goes through a soft limiter (clean below ~80%: nothing changes there)
    this.master = this.ctx.createGain()
    this.master.gain.value = 0.5
    const limiter = this.ctx.createWaveShaper()
    limiter.curve = softClip()
    for (const g of [this.backingGain, this.guideGain, this.metroGain]) g.connect(this.master)
    // your voice is evened out before the limiter: loud notes are held down so a voice turned up
    // (over a YouTube video) stays clear instead of crackling in the limiter
    const even = this.ctx.createDynamicsCompressor()
    even.threshold.value = -16
    even.knee.value = 8
    even.ratio.value = 6
    even.attack.value = 0.003
    even.release.value = 0.15
    this.voiceGain.connect(even).connect(this.master)
    this.master.connect(limiter).connect(this.ctx.destination)
    this.voiceChain = new VoiceChain(this.ctx, this.voiceGain)
    this.musicTap = this.ctx.createAnalyser()
    this.musicTap.fftSize = 2048
    this.musicTap.smoothingTimeConstant = 0.15
    this.backingGain.connect(this.musicTap)
    this.keepSoundOn()
  }

  /**
   * Phones can stop the audio under us: turning the mic on or off switches the phone's
   * audio mode, plugging in earphones changes the route, a call comes in. The audio then
   * sits "interrupted" or "suspended" — silent, the clock frozen — and before, nothing
   * started it again until the page was reloaded. Now: try to resume at once, and if the
   * phone wants a touch first, the next tap anywhere does it.
   */
  private keepSoundOn() {
    const wanted = () => this.playing && this.ctx.state !== 'running' && this.ctx.state !== 'closed'
    this.ctx.addEventListener('statechange', () => {
      if (this.ctx.state === 'running') this.syncGains()
      if (!wanted()) return
      void this.resumeSoon().then((ok) => {
        if (!ok && wanted()) this.onSilenced?.()
      })
    })
    const onTouch = () => {
      if (this.ctx.state !== 'running' && this.ctx.state !== 'closed') void this.ctx.resume().catch(() => undefined)
    }
    for (const ev of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(ev, onTouch, { capture: true, passive: true })
    // back to the page (a call, the lock screen, another app): wake the sound if it went to sleep
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && wanted()) void this.resumeSoon()
    })
  }

  /**
   * Put every bus at the volume it should have, straight away. Volume moves are gradual
   * (a glide to the new value); if one was lost while the sound was interrupted, a bus could
   * stay at the wrong level until the next time the slider was touched. Starting to play
   * always makes it right.
   */
  private syncGains() {
    const now = this.ctx.currentTime
    const buses = { backing: this.backingGain, guide: this.guideGain, metronome: this.metroGain, voice: this.voiceGain }
    for (const [k, g] of Object.entries(buses) as [keyof typeof buses, GainNode][]) {
      g.gain.cancelScheduledValues(now)
      g.gain.setValueAtTime(this.vol[k], now)
    }
  }

  // The audio clock stopped moving while it says "running" (an iPhone's output that went
  // dead after the mic was switched or earphones changed): the sound is silent and nothing
  // else shows it. Seen from the frame loop; waking the context up again brings it back.
  private clockSeen = { ctx: 0, at: 0 }
  private recovering = false
  private watchClock() {
    const c = this.ctx.currentTime
    const now = performance.now()
    if (c !== this.clockSeen.ctx || this.ctx.state !== 'running' || document.hidden) {
      this.clockSeen = { ctx: c, at: now }
      return
    }
    if (now - this.clockSeen.at < 1200 || this.recovering) return
    this.recovering = true
    void (async () => {
      try {
        await this.ctx.suspend()
        await new Promise((r) => setTimeout(r, 60))
        if (!(await this.resumeSoon(900)) && this.playing) this.onSilenced?.()
      } catch {
        /* closed meanwhile */
      } finally {
        this.clockSeen = { ctx: this.ctx.currentTime, at: performance.now() + 2500 } // give it time before looking again
        this.recovering = false
      }
    })()
  }

  /** Resume, but never wait forever: an interrupted iPhone audio can hold this promise until it's touched. */
  private async resumeSoon(ms = 700): Promise<boolean> {
    if (this.ctx.state === 'running') return true
    try {
      await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, ms))])
    } catch {
      /* not allowed without a touch */
    }
    this.steady = null
    return (this.ctx.state as string) === 'running'
  }

  /**
   * The music right now, by band (0..1 each): sub (kick, 35–90 Hz), bass (90–250),
   * mid (snare, claps, 1–4 kHz), high (hi-hats, 6–14 kHz) and overall level.
   */
  bands(): { sub: number; bass: number; mid: number; high: number; level: number } {
    if (!this.anchor) return { sub: 0, bass: 0, mid: 0, high: 0, level: 0 }
    const n = this.musicTap.frequencyBinCount
    this.tapData ??= new Uint8Array(n)
    const d = this.tapData
    this.musicTap.getByteFrequencyData(d)
    const hz = this.ctx.sampleRate / this.musicTap.fftSize
    const band = (lo: number, hi: number) => {
      const a = Math.max(1, Math.floor(lo / hz))
      const b = Math.min(n, Math.max(a + 1, Math.ceil(hi / hz)))
      let sum = 0
      for (let i = a; i < b; i++) sum += d[i]
      return sum / (b - a) / 255
    }
    return { sub: band(35, 90), bass: band(90, 250), mid: band(1000, 4000), high: band(6000, 14000), level: band(35, 14000) }
  }

  /** How hard the low end (kick, bass) is hitting right now, 0..1. */
  bassLevel(): number {
    return this.bands().sub
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }
  private emit() {
    this.listeners.forEach((l) => l())
  }

  get playing() {
    return this.anchor !== null
  }

  /** Output latency the browser reports (seconds). */
  get outputLatency(): number {
    return (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0)
  }

  /** Song time currently being scheduled (ahead of what the ear hears by outputLatency). */
  time(): number {
    if (!this.anchor) return this.pausedAt
    return songTimeAt(this.anchor, this.smoothCtxTime())
  }

  /**
   * Phones: an audio output opened while the mic was on keeps running in "call" mode
   * (thin, mono — a buzz on Bluetooth) until it's restarted. After the mic is released,
   * pause and resume it for a moment so the phone rebuilds it as music. Not on computers,
   * which don't switch.
   */
  async refreshOutput() {
    if (!matchMedia('(pointer: coarse)').matches || this.ctx.state === 'closed') return
    try {
      if (this.ctx.state === 'running') {
        await this.ctx.suspend()
        await new Promise((r) => setTimeout(r, 80))
      }
    } catch {
      /* closed meanwhile */
    }
    // never left suspended: if the phone won't resume it on its own, the next tap does
    if (!(await this.resumeSoon()) && this.playing) this.onSilenced?.()
  }

  // The audio clock moves in uneven steps (5–16 ms between screen frames here, bigger
  // in Safari), so the graph would scroll in uneven steps: a judder. This clock runs on
  // the screen's own steady timer and gently follows the audio clock; a seek or a stall
  // (more than 50 ms apart) snaps back to it at once.
  private steady: { ctx: number; perf: number } | null = null
  private smoothCtxTime(): number {
    const c = this.ctx.currentTime
    const p = performance.now() / 1000
    const s = this.steady
    if (!s) {
      this.steady = { ctx: c, perf: p }
      return c
    }
    const predicted = s.ctx + (p - s.perf)
    const err = c - predicted
    const next = Math.abs(err) > 0.05 ? c : predicted + err * 0.06
    this.steady = { ctx: Math.max(next, s.ctx), perf: p } // never backwards
    return this.steady.ctx
  }

  /**
   * How far the listener's ear lags behind the scheduled audio (output buffer +
   * device, incl. Bluetooth), in seconds. Set by the studio from calibration.
   */
  heardLag = 0

  /**
   * Song time the listener is hearing right now. Never earlier than where
   * playback started, so after resuming the playhead waits for the sound
   * instead of jumping back.
   */
  heardTime(): number {
    if (!this.anchor) return this.pausedAt
    return Math.max(this.anchor.songStart, this.time() - this.heardLag * this.speed)
  }

  songTimeAtCtx(ctxTime: number): number {
    if (!this.anchor) return this.pausedAt
    return songTimeAt(this.anchor, ctxTime)
  }

  /** Buffer seconds of the current stems that have arrived (the one that's behind). */
  private loadedSec(): number {
    const st = this.stems
    if (!st) return 0
    return Math.min(st.backing.loaded, st.guide?.loaded ?? Infinity)
  }
  private get allLoaded(): boolean {
    const st = this.stems
    return !!st && st.backing.done && (st.guide?.done ?? true)
  }
  /** Song seconds loaded so far (the grey part of the progress bar). */
  get loadedTime(): number {
    if (!this.stems) return 0
    return this.allLoaded ? this.duration : Math.min(this.duration, this.loadedSec() * this.speed)
  }

  /** Follow the current stems as they fill in: resume after a stall, update the bar. */
  private watch() {
    this.unwatch?.()
    const st = this.stems
    if (!st) return
    const on = () => {
      if (this.stems !== st) return
      const broke = st.backing.error ?? st.guide?.error
      if (broke && broke.name !== 'AbortError' && !this.failed) {
        // the rest of the song can't be had: say so, instead of waiting for it for ever
        this.failed = true
        if (this.anchor) this.pausedAt = clampSeek(this.heardTime(), this.duration)
        this.stop()
        this.buffering = false
        this.emit()
        this.onFailed?.('The song stopped loading. Check your connection, then open it again.')
        return
      }
      if (this.buffering && (this.allLoaded || this.loadedSec() >= this.pausedAt / this.speed + RESUME_AHEAD)) {
        this.buffering = false
        void this.play()
        return
      }
      const now = performance.now()
      if (this.allLoaded || now - this.lastLoadedEmit > 250) {
        this.lastLoadedEmit = now
        this.emit()
      }
    }
    const offs = [st.backing.subscribe(on), st.guide?.subscribe(on)]
    this.unwatch = () => offs.forEach((o) => o?.())
  }

  /** `at`: where in the song to be with it (the same song from another source keeps its place). */
  async setSource(source: AudioSource | null, at = 0) {
    this.link?.pause()
    this.startToken++
    this.starting = false
    this.stop()
    this.buffering = false
    this.failed = false
    this.unwatch?.()
    this.loadAbort?.abort()
    this.source?.dispose?.()
    this.source = source
    this.variants.clear()
    this.stems = null
    this.duration = source?.duration ?? 0
    this.pausedAt = at ? clampSeek(at, this.duration) : 0
    this.speed = 1
    this.semitones = 0
    if (source) await this.loadVariant(1, 0)
    this.emit()
  }

  /** Stop waiting for a source that is still loading (its setSource ends with an AbortError). */
  cancelLoad() {
    this.loadAbort?.abort()
  }

  /** Change speed/transpose. Resumes at the same song position. */
  async setVariant(speed: number, semitones: number) {
    if (!this.source) return
    if (!this.source.canSpeed) speed = 1
    if (!this.source.canTranspose) semitones = 0
    if (speed === this.speed && semitones === this.semitones && this.stems) return
    const wasPlaying = this.playing || this.buffering
    const at = this.heardTime()
    this.stop()
    this.buffering = false
    this.pausedAt = at
    await this.loadVariant(speed, semitones)
    if (wasPlaying) void this.play()
  }

  private async loadVariant(speed: number, semitones: number) {
    const key = `${speed}|${semitones}`
    let stems = this.variants.get(key)
    if (!stems) {
      // a version still downloading stops here: it's dropped (fetched again if picked again)
      this.loadAbort?.abort()
      for (const [k, v] of this.variants) if (!v.backing.done || (v.guide && !v.guide.done)) this.variants.delete(k)
      const ac = new AbortController()
      this.loadAbort = ac
      const got = await this.source!.load(this.ctx, speed, semitones, ac.signal)
      if (ac.signal.aborted) throw new DOMException('aborted', 'AbortError')
      stems = { backing: asTrack(got.backing), guide: got.guide && asTrack(got.guide) }
      // Decoded audio is big (~10 MB per stem-minute): keep only the current and the previous version.
      if (this.variants.size >= 2) this.variants.delete(this.variants.keys().next().value!)
      this.variants.set(key, stems)
    }
    this.stems = stems
    this.speed = speed
    this.semitones = semitones
    this.watch()
    this.emit()
  }

  /**
   * Play a recorded take instead of / alongside the stems. `start` is the song
   * time of the first sample; the recording runs in real time, so at playback
   * speed s it covers song time at s × its duration (same as when it was sung).
   */
  setVoice(v: { buffer: AudioBuffer; start: number } | null) {
    const wasPlaying = this.playing
    if (wasPlaying) this.pause()
    this.voice = v
    if (wasPlaying) void this.play()
  }

  setVolume(stem: 'backing' | 'guide' | 'metronome' | 'voice', v: number) {
    this.vol[stem] = v
    const g = stem === 'backing' ? this.backingGain : stem === 'guide' ? this.guideGain : stem === 'voice' ? this.voiceGain : this.metroGain
    g.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02)
  }

  async play() {
    if (!this.stems || this.playing || this.starting || this.failed) return
    this.buffering = false
    this.stallHold = false
    if (this.pausedAt >= this.duration - 0.05) this.pausedAt = this.loop?.start ?? 0
    if (this.window && (this.pausedAt >= this.window.end - 0.05 || this.pausedAt < this.window.start)) this.pausedAt = this.window.start
    // the player is started right here, inside the tap: a browser only lets a video make sound then
    const link = this.link
    link?.kick(this.pausedAt, this.speed)
    if (this.ctx.state !== 'running') {
      // waiting for the audio to wake up: other play() calls (a second tap, a seek, the
      // download catching up) must not start a second copy of the song on top of this one
      this.starting = true
      try {
        if (!(await this.resumeSoon())) this.onSilenced?.() // (play is a tap, so this rarely happens; the next tap resumes it)
      } finally {
        this.starting = false
      }
      if (this.playing || !this.stems) return
    }
    this.syncGains()
    if (link) {
      // wait for the player to be really playing, then run the clock from where it is
      const token = ++this.startToken
      this.starting = true
      this.buffering = true
      this.emit()
      const at = await link.started()
      if (token !== this.startToken) return // paused or moved on meanwhile
      this.starting = false
      this.buffering = false
      if (at === null) {
        this.emit()
        return // it could not start: embed.ts has told the page
      }
      this.pausedAt = clampSeek(at, this.duration)
    }
    const bufferOffset = this.pausedAt / this.speed
    // that part of the song hasn't arrived yet: wait for it (the spinner shows)
    if (!this.allLoaded && bufferOffset > this.loadedSec() - 0.25) {
      this.buffering = true
      this.emit()
      return
    }
    const startCtx = this.ctx.currentTime + 0.03
    this.startStems(startCtx, bufferOffset)
    if (this.voice) this.startVoice(startCtx, this.pausedAt)
    this.anchor = { ctxStart: startCtx, songStart: this.pausedAt, speed: this.speed }
    this.steady = null
    this.nextBeat = -1
    this.emit()
  }

  /** Start the stems at context time `when`, `offset` buffer seconds in. */
  private startStems(when: number, offset: number, fadeIn = 0) {
    const st = this.stems!
    const players: { src: AudioBufferSourceNode; gain: GainNode }[] = []
    for (const [track, bus] of [[st.backing, this.backingGain], [st.guide, this.guideGain]] as const) {
      if (!track || offset >= track.buffer.duration) continue
      const src = this.ctx.createBufferSource()
      src.buffer = track.buffer
      const gain = this.ctx.createGain()
      src.connect(gain).connect(bus)
      if (fadeIn) {
        gain.gain.setValueAtTime(0, when)
        gain.gain.linearRampToValueAtTime(1, when + fadeIn)
      }
      src.start(when, offset)
      players.push({ src, gain })
    }
    this.stemNodes.push(...players)
    this.armedUntil = this.allLoaded ? Infinity : this.loadedSec()
    return players
  }

  /**
   * More of the song has arrived than the players were started with: start fresh
   * players on the same buffers at the exact same spot and cross-fade (10 ms) — the
   * same samples on both sides, so nothing is heard.
   */
  private rearm() {
    if (!this.anchor) return
    const when = this.ctx.currentTime + 0.05
    const offset = songTimeAt(this.anchor, when) / this.speed
    const old = this.stemNodes
    this.stemNodes = []
    this.startStems(when, offset, 0.01)
    for (const { src, gain } of old) {
      gain.gain.setValueAtTime(1, when)
      gain.gain.linearRampToValueAtTime(0, when + 0.01)
      try {
        src.stop(when + 0.02)
      } catch {
        /* already stopped */
      }
      src.onended = () => {
        src.disconnect()
        gain.disconnect()
      }
    }
  }

  /** Start the take so that it lines up with song time `songT` at context time `when`. */
  private startVoice(when: number, songT: number, fadeIn = 0) {
    if (!this.voice) return
    const r = (songT - this.voice.start) / this.speed // seconds into the recording
    if (r >= this.voice.buffer.duration) return
    const src = this.ctx.createBufferSource()
    src.buffer = this.voice.buffer
    const gain = this.ctx.createGain()
    src.connect(gain).connect(this.voiceChain.input)
    if (fadeIn) {
      gain.gain.setValueAtTime(0, when)
      gain.gain.linearRampToValueAtTime(1, when + fadeIn)
    }
    if (r >= 0) src.start(when, r)
    else src.start(when - r, 0)
    this.nodes.push(src)
    this.voiceNode = { src, gain }
  }

  /**
   * Swap in a re-rendered take (new pitch / tune) without stopping anything: the new
   * one starts exactly where playback is, with a 20 ms crossfade.
   */
  replaceVoiceBuffer(buffer: AudioBuffer) {
    if (!this.voice) return
    this.voice = { ...this.voice, buffer }
    if (!this.anchor) return
    const when = this.ctx.currentTime + 0.02
    const old = this.voiceNode
    this.startVoice(when, songTimeAt(this.anchor, when), 0.02)
    if (old) {
      old.gain.gain.setValueAtTime(1, when)
      old.gain.gain.linearRampToValueAtTime(0, when + 0.02)
      try {
        old.src.stop(when + 0.03)
      } catch {
        /* already stopped */
      }
    }
  }

  /** Stop exactly at what the listener heard last — resuming continues from there. */
  pause() {
    this.startToken++
    this.starting = false
    this.stallHold = false
    this.link?.pause()
    if (this.buffering) {
      this.buffering = false
      this.emit()
      return
    }
    if (!this.anchor) return
    this.pausedAt = clampSeek(this.heardTime(), this.duration)
    this.stop()
    this.emit()
  }

  private stop() {
    for (const n of this.nodes) {
      try {
        n.stop()
      } catch {
        /* already stopped */
      }
      n.disconnect()
    }
    this.nodes = []
    for (const { src, gain } of this.stemNodes) {
      try {
        src.stop()
      } catch {
        /* already stopped */
      }
      src.disconnect()
      gain.disconnect()
    }
    this.stemNodes = []
    this.voiceNode = null
    this.anchor = null
    this.steady = null
  }

  seek(t: number) {
    const wasPlaying = this.playing || this.buffering
    this.buffering = false
    this.onDiscontinuity?.() // while still "playing", so takes end without a results popup
    this.stop()
    if (this.window) t = Math.max(this.window.start, Math.min(t, this.window.end - 0.05))
    this.pausedAt = clampSeek(t, this.duration)
    this.startToken++
    this.starting = false
    if (this.link) {
      if (wasPlaying || this.stallHold) this.link.kick(this.pausedAt, this.speed) // seek + keep playing
      else this.link.seek(this.pausedAt)
    }
    this.stallHold = false
    if (wasPlaying) void this.play()
    this.emit()
  }

  /** Call every animation frame: handles looping, song end and metronome scheduling. */
  tick() {
    if (!this.anchor) return
    this.watchClock()
    const t = this.time()
    const jump = loopJump(t, this.loop)
    if (jump !== null) {
      this.seek(jump)
      return
    }
    if (this.window && this.heardTime() >= this.window.end) {
      this.pausedAt = this.window.end
      this.link?.pause()
      this.stop()
      this.emit()
      return
    }
    if (t >= this.duration) {
      this.pausedAt = this.duration
      this.link?.pause()
      this.stop()
      this.onDiscontinuity?.()
      this.onEnded?.()
      this.emit()
      return
    }
    if (this.link) this.followLink(t)
    if (this.armedUntil !== Infinity) {
      const pos = t / this.speed
      const loaded = this.allLoaded ? Infinity : this.loadedSec()
      if (pos >= this.armedUntil - 1.5 && loaded > this.armedUntil + 0.5) this.rearm()
      else if (pos >= this.armedUntil - 0.05) {
        // caught up with the download: wait for more (playback carries on by itself)
        this.pausedAt = Math.min(t, this.armedUntil * this.speed)
        this.stop()
        this.buffering = true
        this.emit()
        return
      }
    }
    if (this.metronome && this.tempo) this.scheduleClicks(t)
  }

  /** The silent clock keeps in step with the player: a small gap is closed gently, a big one by moving the player. */
  private followLink(t: number) {
    const link = this.link!
    const d = link.drift(t)
    if (d === null || !this.anchor) return
    if (Math.abs(d) < 0.05) return // (the player's time arrives in steps: less than this is just that)
    if (this.voice) {
      // listening back: your recording follows the clock, so it is the player that moves
      if (Math.abs(d) > 0.4) link.seek(t)
    } else if (Math.abs(d) > 1.5) link.seek(t)
    else this.anchor.songStart += Math.max(-0.025, Math.min(0.025, d * 0.25)) // many tiny nudges, never one visible jump
    link.settled()
  }

  /** The player ran out of video to play (slow connection): the clock waits for it. */
  private linkStalled = () => {
    if (!this.anchor) return
    this.pausedAt = clampSeek(this.time(), this.duration)
    this.stop()
    this.buffering = true
    this.stallHold = true
    this.emit()
  }

  private linkResumed = () => {
    if (!this.stallHold) return
    this.stallHold = false
    this.buffering = false
    void this.play()
  }

  /** Use (or stop using, with null) a player for the sound. */
  setLink(link: MediaLink | null) {
    this.link?.pause()
    this.link = link
    if (link) {
      link.onStall = this.linkStalled
      link.onResume = this.linkResumed
    }
  }

  private scheduleClicks(t: number) {
    const beat = 60 / this.tempo!
    const horizon = t + 0.15 * this.speed
    if (this.nextBeat < 0) this.nextBeat = Math.ceil((t - this.firstBeat) / beat)
    while (this.firstBeat + this.nextBeat * beat < horizon) {
      const bt = this.firstBeat + this.nextBeat * beat
      if (bt >= t - 0.01) {
        const when = ctxTimeFor(this.anchor!, bt)
        const accent = ((this.nextBeat % this.beatsPerBar) + this.beatsPerBar) % this.beatsPerBar === 0
        click(this.ctx, this.metroGain, when, accent)
      }
      this.nextBeat++
    }
  }

  /** The music without the singer, as loaded so far (done: all of it). */
  musicBuffer(): { buffer: AudioBuffer; done: boolean } | null {
    const b = this.stems?.backing
    return b ? { buffer: b.buffer, done: b.done } : null
  }

  /** The original singer's vocal over [from, to] of the song (one channel), or null without it. */
  vocalSamples(from: number, to: number): { samples: Float32Array; sampleRate: number } | null {
    const g = this.stems?.guide
    if (!g || !this.duration) return null
    const buf = g.buffer
    const k = buf.duration / this.duration // a sped-up or slowed version: the same stretch of the song
    const a = Math.max(0, Math.floor(from * k * buf.sampleRate))
    const b = Math.min(Math.floor(Math.min(to * k, g.loaded) * buf.sampleRate), buf.length)
    if (b - a < buf.sampleRate) return null // not enough of it decoded yet
    return { samples: buf.getChannelData(0).subarray(a, b), sampleRate: buf.sampleRate }
  }

  /**
   * How loud the original singer is while singing, over [from, to] of the song (sung-level
   * RMS of their vocal stem, as it plays at full volume), or null without a vocal stem.
   * Reads every 4th sample: a few milliseconds even for a whole song.
   */
  vocalLevel(from: number, to: number): number | null {
    const v = this.vocalSamples(from, to)
    return v ? sungLevel(v.samples, 4) : null
  }

  /** The guide-vocal bus (used by the loopback self-test). */
  guideOutput(): AudioNode {
    return this.guideGain
  }

  /** Short click at an exact context time (also used by latency calibration). */
  click(when: number, accent = true) {
    click(this.ctx, this.metroGain, when, accent)
  }

  dispose() {
    this.stop()
    this.unwatch?.()
    this.loadAbort?.abort()
    this.listeners.clear()
    void this.ctx.close()
  }
}

/**
 * The master limiter's curve. The mix goes in at half level, so the curve sees −2…+2 of the
 * mix: straight up to 0.8 (nothing changes), then a smooth knee that levels off at 1.
 */
function softClip(): Float32Array<ArrayBuffer> {
  const n = 4097
  const c = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1) - 0.5) * 4
    const a = Math.abs(x)
    c[i] = a <= 0.8 ? x : Math.sign(x) * (0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2))
  }
  return c
}

function click(ctx: BaseAudioContext, out: AudioNode, when: number, accent: boolean) {
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.frequency.value = accent ? 1600 : 1100
  g.gain.setValueAtTime(0, when)
  g.gain.linearRampToValueAtTime(accent ? 0.9 : 0.55, when + 0.001)
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.05)
  o.connect(g).connect(out)
  o.start(when)
  o.stop(when + 0.06)
}

// ---- sources --------------------------------------------------------------

/** A plain local audio file: no stems, no speed or key change. */
export function fileSource(buffer: AudioBuffer): AudioSource {
  return {
    duration: buffer.duration,
    hasGuide: false,
    canSpeed: false,
    canTranspose: false,
    load: async () => ({ backing: buffer }),
  }
}

/**
 * Stems of an analysed song, downloaded once at the original speed. Other speeds are made
 * from them in the browser (same pitch) — the server isn't asked to convert anything.
 */
export function analyzerSource(
  duration: number,
  /** The stem, ready to play: open once its first part has arrived (see stream.ts). */
  fetchStem: (ctx: BaseAudioContext, stem: 'backing' | 'vocals', signal: AbortSignal) => Promise<StemTrack>,
  /** 0..1 while another speed is being made */
  onStretch: (f: number) => void = () => {},
): AudioSource {
  // the download is the source's own: picking a speed while it's still arriving mustn't stop it
  const own = new AbortController()
  let original: Promise<[StemTrack, StemTrack | null]> | null = null
  const source: AudioSource = {
    duration,
    hasGuide: true,
    canSpeed: true,
    canTranspose: false,
    dispose: () => own.abort(),
    load: async (ctx, speed, _semis, signal) => {
      // (the singer's own voice isn't kept for every song: without it there is only the music)
      original ??= Promise.all([
        fetchStem(ctx, 'backing', own.signal),
        fetchStem(ctx, 'vocals', own.signal).catch((e: Error) => {
          if (e.name === 'AbortError') throw e
          return null
        }),
      ])
      original.catch(() => (original = null)) // failed: try again next time
      const [backing, guide] = await original
      source.hasGuide = !!guide
      if (!guide) {
        if (speed === 1) return { backing }
        await allOf(backing, signal)
        return { backing: await stretchStem(ctx, backing.buffer, speed, false, signal, onStretch) }
      }
      if (speed === 1) return { backing, guide }
      await Promise.all([allOf(backing, signal), allOf(guide, signal)])
      const done = [0, 0]
      const part = (i: number) => (f: number) => {
        done[i] = f
        onStretch((done[0] + done[1]) / 2)
      }
      // one after the other: easier on a phone's memory and processor
      const music = await stretchStem(ctx, backing.buffer, speed, false, signal, part(0))
      const voice = await stretchStem(ctx, guide.buffer, speed, true, signal, part(1))
      return { backing: music, guide: voice }
    },
  }
  return source
}


/**
 * The song's sound comes from its own player (see embed.ts): this source is only silence
 * of the right length, so the engine can keep time for the graph, the lyrics and the recording.
 */
export function embedSource(duration: number): AudioSource {
  return {
    duration,
    hasGuide: false,
    canSpeed: true,
    canTranspose: false,
    load: async (ctx, speed) => {
      const rate = 8000
      return { backing: ctx.createBuffer(1, Math.max(1, Math.ceil((duration / speed) * rate)) + rate, rate) }
    },
  }
}

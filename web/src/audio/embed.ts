// The song's sound from the song's own YouTube player, not from Lemody's server. The player
// is the one thing that plays the music (with its video behind the graph); Lemody's engine
// runs silently beside it as the clock for the graph, the lyrics and the singer's recording,
// and keeps in step with the player. Nothing of the recording is stored or sent by Lemody.

import type { MediaLink } from './engine'

export interface YTPlayer {
  playVideo(): void
  pauseVideo(): void
  seekTo(s: number, ahead: boolean): void
  cueVideoById(o: { videoId: string; startSeconds: number }): void
  getCurrentTime(): number
  getPlayerState(): number
  setPlaybackRate(r: number): void
  getAvailablePlaybackRates(): number[]
  setVolume(v: number): void
  unMute(): void
  mute(): void
  destroy(): void
}
export interface YTApi {
  Player: new (el: HTMLElement, opts: unknown) => YTPlayer
}
declare global {
  interface Window {
    YT?: YTApi
    onYouTubeIframeAPIReady?: () => void
  }
}

let apiLoad: Promise<YTApi> | null = null
export function loadApi(): Promise<YTApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  apiLoad ??= new Promise((ok, no) => {
    const prev = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      prev?.()
      ok(window.YT!)
    }
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.async = true
    s.onerror = () => {
      apiLoad = null
      no(new Error('The video player could not be loaded.'))
    }
    document.head.appendChild(s)
  })
  return apiLoad
}

const PLAYING = 1
const BUFFERING = 3
/** No sign of playing this long after asking: the player can't (or won't) play here. */
const START_TIMEOUT = 9000

/** Playback rates the player offers: the song's speed is one of these. */
export const EMBED_RATES = [0.5, 0.75, 1, 1.25]
export const nearestRate = (r: number) => EMBED_RATES.reduce((a, b) => (Math.abs(b - r) < Math.abs(a - r) ? b : a))

export class EmbedAudio implements MediaLink {
  private p: YTPlayer | null = null
  private ready = false
  private dead = false
  private want: { t: number; rate: number; play: boolean; muted?: boolean } | null = null
  private waiters: ((t: number | null) => void)[] = []
  private timer: ReturnType<typeof setTimeout> | undefined
  private vol = 1
  private rateNow = 1
  /** the picture stays hidden until it has played once (the results: nothing shows before play) */
  private held = false
  get holdPicture() {
    return this.held
  }
  set holdPicture(v: boolean) {
    this.held = v
    if (v) this.hasPlayed = false
  }
  /** it has played since its picture was last held */
  hasPlayed = false
  /** its picture is moving now */
  pictureOn = false
  /** song time = this video's time + offset (a karaoke video that starts earlier or later than the original) */
  offset = 0
  private at = (t: number) => Math.max(0, t - this.offset)
  stalled = false
  /** the player can't be used: it won't embed, or would not start (the song then plays from Lemody's own copy) */
  failed = false
  /** YouTube's error code when it refused (101 / 150: not on other sites), 0 when it would not start */
  failCode = 0
  onStall: (() => void) | null = null
  onResume: (() => void) | null = null
  onFail: ((why: string) => void) | null = null
  /** the picture started (or stopped) playing */
  onPicture: ((on: boolean) => void) | null = null
  /** something to tell the singer that isn't the end of the video (a tap is needed) */
  onNote: ((text: string) => void) | null = null
  private priming = false
  private primed = false

  // what the player says its time is, and when that last changed (its answer comes in steps)
  private last = { v: -1, at: 0 }
  private diffs: number[] = []

  readonly videoId: string
  constructor(videoId: string) {
    this.videoId = videoId
  }

  /** Make the player inside `host` (once; the player keeps its place when the page redraws). */
  private host: HTMLElement | null = null
  attach(host: HTMLElement) {
    if (this.dead || this.host === host) return
    if (this.p) {
      // the page moved the picture to another place (a phone turned round): a new player there
      try {
        this.p.destroy()
      } catch {
        /* already gone */
      }
      this.p = null
      this.ready = false
    }
    this.host = host
    const div = document.createElement('div')
    host.appendChild(div)
    void loadApi()
      .then((YT) => {
        if (this.dead || this.host !== host) return
        this.p = new YT.Player(div, {
          videoId: this.videoId,
          playerVars: { controls: 0, disablekb: 1, fs: 0, modestbranding: 1, rel: 0, iv_load_policy: 3, playsinline: 1, cc_load_policy: 0, origin: location.origin },
          events: {
            onReady: () => {
              if (this.dead || !this.p) return // closed while it was still loading
              this.ready = true
              this.p!.unMute()
              this.p!.setVolume(Math.round(this.vol * 100))
              host.dispatchEvent(new Event('embed-ready'))
              const w = this.want
              if (w) this.kick(w.t, w.rate, w.play, w.muted)
            },
            onStateChange: (e: { data: number }) => this.state(e.data),
            onError: (e: { data: number }) => {
              this.failCode = e.data
              this.fail(e.data === 101 || e.data === 150 ? 'This video can’t be played on other sites.' : 'The video could not be played.')
            },
            onAutoplayBlocked: () => this.block(),
          },
        })
      })
      .catch((e: Error) => this.fail(e.message))
  }

  /** The browser would not start the sound without a tap: the next tap on play does it. */
  private block() {
    clearTimeout(this.timer)
    this.priming = false
    this.waiters.splice(0).forEach((f) => f(null))
    this.onNote?.('Tap play to start the sound.')
  }

  /**
   * Called from a tap that will start the song a little later (starting a test asks for the
   * microphone first): the player plays a moment with no sound, so it is allowed to make sound afterwards.
   */
  prime() {
    if (!this.ready || this.failed || this.primed) return
    this.primed = true
    this.priming = true
    this.p!.setVolume(0)
    this.p!.playVideo()
  }

  private state(s: number) {
    if (this.priming && s === PLAYING) {
      this.priming = false
      this.p!.pauseVideo()
      this.p!.setVolume(Math.round(this.vol * 100))
      return
    }
    if (s === PLAYING && !this.want?.play) {
      // a seek on a video that hasn't started yet starts it: it stays paused until it is asked to play
      this.p!.pauseVideo()
      return
    }
    if (s === PLAYING) {
      clearTimeout(this.timer)
      this.last = { v: -1, at: 0 }
      this.diffs = []
      const t = this.p!.getCurrentTime() + this.offset
      const was = this.stalled
      this.stalled = false
      this.hasPlayed = true
      this.pictureOn = true
      this.onPicture?.(true)
      const w = this.waiters.splice(0)
      w.forEach((f) => f(t))
      if (was) this.onResume?.()
    } else if (s === BUFFERING && this.want?.play) {
      if (!this.stalled && !this.waiters.length) {
        this.stalled = true
        this.onStall?.()
      }
    } else if (s === 2) {
      this.pictureOn = false
      this.onPicture?.(false)
    }
  }

  private fail(why: string) {
    if (this.failed) return
    this.failed = true
    clearTimeout(this.timer)
    const w = this.waiters.splice(0)
    w.forEach((f) => f(null))
    this.pictureOn = false
    this.onPicture?.(false)
    this.onFail?.(why)
  }

  // ---- MediaLink: what the engine asks of the player ---------------------------------------

  /** Seek and start. Called straight from the tap that starts the song (the browser allows sound then). */
  kick(t: number, rate: number, play = true, muted = false) {
    this.want = { t, rate, play, muted }
    if (!this.p || !this.ready || this.failed) return
    if (this.priming) {
      this.priming = false
      this.p.setVolume(Math.round(this.vol * 100))
    }
    this.rate(rate)
    if (!play && this.cueAt(t)) return
    this.p.seekTo(this.at(t), true)
    this.last = { v: -1, at: 0 }
    this.diffs = []
    if (play) {
      if (muted) this.p.mute()
      else this.p.unMute()
      this.p.playVideo()
      clearTimeout(this.timer)
      this.timer = setTimeout(() => this.waiters.length && this.fail('The video did not start.'), START_TIMEOUT)
    }
  }

  /** Resolves with the player's time once it is really playing; null if it couldn't. */
  started(): Promise<number | null> {
    if (this.failed) return Promise.resolve(null)
    return new Promise((ok) => this.waiters.push(ok))
  }

  pause() {
    if (this.want) this.want.play = false
    this.stalled = false
    clearTimeout(this.timer)
    const w = this.waiters.splice(0)
    w.forEach((f) => f(null)) // a start still waiting is cancelled (the engine looks at its own token)
    if (this.ready && !this.failed) this.p!.pauseVideo()
  }

  /** Not started yet and not asked to play: a seek would start it, so it is cued at the spot instead (its picture stays clean). */
  private cueAt(t: number): boolean {
    const st = this.p!.getPlayerState()
    if (this.want?.play || (st !== -1 && st !== 5)) return false
    this.p!.cueVideoById({ videoId: this.videoId, startSeconds: this.at(t) })
    return true
  }

  seek(t: number) {
    if (this.want) this.want.t = t
    if (this.ready && !this.failed) {
      if (this.cueAt(t)) return
      this.p!.seekTo(this.at(t), true)
      this.last = { v: -1, at: 0 }
      this.diffs = []
    }
  }

  rate(r: number) {
    const rate = nearestRate(r)
    if (this.want) this.want.rate = rate
    if (this.ready && rate !== this.rateNow) {
      this.p!.setPlaybackRate(rate)
      this.rateNow = rate
    }
  }

  volume(v: number) {
    this.vol = Math.max(0, Math.min(1, v))
    if (!this.ready) return
    // (phones' own players ignore a volume level but do obey mute: all the way down is mute)
    if (this.vol <= 0.01) this.p!.mute()
    else {
      this.p!.unMute()
      this.p!.setVolume(Math.round(this.vol * 100))
    }
  }

  /**
   * How far the player is ahead (+) of the engine's clock at `engineTime`, as the middle of
   * the last few readings. Its time arrives in steps, so a reading counts at the moment it changed.
   */
  drift(engineTime: number): number | null {
    if (!this.ready || this.failed || this.stalled || this.p!.getPlayerState() !== PLAYING) return null
    const v = this.p!.getCurrentTime()
    if (v !== this.last.v) {
      this.last = { v, at: performance.now() }
      this.diffs.push(v - engineTime + this.offset)
      if (this.diffs.length > 9) this.diffs.shift()
    }
    if (this.diffs.length < 6) return null
    const s = [...this.diffs].sort((a, b) => a - b)
    return s[s.length >> 1]
  }

  /** It is playing now (not paused, not loading). */
  get playing(): boolean {
    return this.ready && !this.failed && this.p!.getPlayerState() === PLAYING
  }

  /** It is meant to be playing (it was started and not paused since). */
  get wanted(): boolean {
    return !!this.want?.play
  }

  /** Volume without remembering it as the level (for fades). */
  level(v: number) {
    if (this.want) this.want.muted = v <= 0.01
    if (!this.ready || this.failed) return
    if (v <= 0.01) this.p!.mute()
    else {
      this.p!.unMute()
      this.p!.setVolume(Math.round(Math.min(1, v) * 100))
    }
  }

  /** Forget the readings (the clock was just adjusted). */
  settled() {
    this.diffs = []
  }

  destroy() {
    this.dead = true
    clearTimeout(this.timer)
    this.waiters.splice(0).forEach((f) => f(null))
    try {
      this.p?.destroy()
    } catch {
      /* already gone */
    }
    this.p = null
    this.ready = false // (the engine may still ask it to pause as the next song opens)
  }
}

/**
 * The results with a karaoke video: the karaoke video (your cover) and the song's own video (the
 * song) play together, in step, and only one is heard and seen. Switching between them is a
 * short crossfade, with nothing stopping or reloading.
 */
export class EmbedPair implements MediaLink {
  readonly cover: EmbedAudio
  readonly song: EmbedAudio
  private front: EmbedAudio
  private vol = 1
  private speed = 1
  /** how far ahead to aim a seek of the one not heard, and whether it has been moved yet */
  private lead = 0
  private seeked = false
  private backSeen = performance.now()
  private fade: ReturnType<typeof setInterval> | undefined
  onStall: (() => void) | null = null
  onResume: (() => void) | null = null

  constructor(cover: EmbedAudio, song: EmbedAudio) {
    this.cover = cover
    this.song = song
    this.front = cover
    for (const e of [cover, song]) {
      e.onStall = () => e === this.front && this.onStall?.()
      e.onResume = () => e === this.front && this.onResume?.()
    }
  }

  private get back() {
    return this.front === this.cover ? this.song : this.cover
  }
  private get both() {
    return this.song.failed ? [this.cover] : [this.cover, this.song]
  }

  /** Which one is heard and seen: your cover (the karaoke video) or the song. */
  show(cover: boolean) {
    const next = cover || this.song.failed ? this.cover : this.song
    if (next === this.front) return
    const prev = this.front
    this.front = next
    this.backSeen = performance.now()
    clearInterval(this.fade)
    // a quick crossfade (phones' players only obey mute: there it is a clean cut)
    const steps = 8
    let i = 0
    next.level(0.02)
    this.fade = setInterval(() => {
      i++
      const k = i / steps
      prev.level(this.vol * (1 - k))
      next.level(this.vol * k)
      if (i >= steps) {
        clearInterval(this.fade)
        prev.level(0)
        next.level(this.vol)
      }
    }, 28)
  }

  get stalled() {
    return this.front.stalled
  }
  get failed() {
    return this.cover.failed
  }

  kick(t: number, rate: number, play = true) {
    this.speed = rate
    this.backSeen = performance.now() + 2000 // (time to start)
    clearInterval(this.fade)
    this.front.volume(this.vol)
    this.back.level(0)
    this.front.kick(t, rate, play)
    if (!this.back.failed) this.back.kick(t, rate, play, true)
  }
  started() {
    return this.front.started()
  }
  pause() {
    this.both.forEach((e) => e.pause())
  }
  seek(t: number) {
    this.both.forEach((e) => e.seek(t))
  }
  rate(r: number) {
    this.speed = r
    this.both.forEach((e) => e.rate(r))
  }
  volume(v: number) {
    this.vol = Math.max(0, Math.min(1, v))
    clearInterval(this.fade)
    this.front.volume(this.vol)
    this.back.level(0)
  }
  drift(engineTime: number) {
    // the one not heard keeps in step by itself: started again if a phone stopped it, moved if it wandered
    const b = this.back
    if (!b.failed && this.front.wanted) {
      const now = performance.now()
      if (b.playing) this.backSeen = now
      // not playing for a moment (a phone paused it, or it got stuck loading): started again, unheard
      if (!b.wanted || now - this.backSeen > 1500) {
        this.backSeen = now
        b.kick(engineTime + this.lead, this.speed, true, true)
      } else if (b.playing) {
        const d = b.drift(engineTime)
        if (d !== null && Math.abs(d) > 0.1) {
          // a seek lands a little late (the player has to load): it learns by how much and aims that far ahead
          if (this.seeked) this.lead = Math.max(0, Math.min(1, this.lead - d))
          this.seeked = true
          b.seek(engineTime + this.lead)
          b.settled()
        }
      }
    }
    return this.front.drift(engineTime)
  }
  settled() {
    this.front.settled()
  }
}

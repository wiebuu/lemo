// The one YouTube player all the 10-second previews play in. It is made ahead of the first press
// and kept, so a press can start it at once, inside the press: browsers only allow sound then.
// (A player made after the press was often ready too late, and the browser kept it silent or still.)

import { loadApi, type YTApi, type YTPlayer } from '../audio/embed'

interface PreviewYT extends YTPlayer {
  loadVideoById(o: { videoId: string; startSeconds: number }): void
  stopVideo(): void
  getVideoData?(): { video_id?: string } | undefined
}

export interface PreviewReport {
  loading?: boolean
  playing?: boolean
  progress?: number
  /** it plays, but the browser would not let it have sound without another tap */
  silent?: boolean
}
export interface PreviewHooks {
  report(r: PreviewReport): void
  /** the ten seconds are over */
  ended(): void
  failed(): void
}

/** Asked to play and still nothing: ask again, then start it without sound (always allowed), then give up. */
export const AGAIN_MS = 1200
export const SILENT_MS = 3500
export const GIVE_UP_MS = 15000
const TICK = 150

interface Job { video: string; at: number; seconds: number; hooks: PreviewHooks }

export class PreviewPlayer {
  private p: PreviewYT | null = null
  private ready = false
  private host: HTMLElement | null = null
  private job: Job | null = null
  /** what was asked for: play or pause */
  private want = false
  /** this preview's picture has moved */
  private started = false
  private silent = false
  private asked = 0
  private again = false
  private timer: ReturnType<typeof setInterval> | undefined
  private volume: () => number
  private api: () => Promise<YTApi>

  constructor(volume: () => number, api: () => Promise<YTApi> = loadApi) {
    this.volume = volume
    this.api = api
  }

  /** Make the player inside `host`, showing `video` (not playing). Once per place. */
  attach(host: HTMLElement, video: string) {
    if (this.host === host) return
    try {
      this.p?.destroy() // (the page was left and opened again: the old one went with it)
    } catch {
      /* already gone */
    }
    this.p = null
    this.ready = false
    this.host = host
    const div = document.createElement('div')
    host.appendChild(div)
    void this.api()
      .then((YT) => {
        if (this.host !== host) return
        const p = new YT.Player(div, {
          videoId: this.job?.video ?? video,
          width: '100%',
          height: '100%',
          playerVars: { controls: 0, disablekb: 1, fs: 0, rel: 0, iv_load_policy: 3, playsinline: 1, origin: location.origin },
          events: {
            onReady: () => {
              if (this.host !== host) return
              this.p = p
              this.ready = true
              if (this.job) this.begin()
            },
            onStateChange: (e: { data: number }) => this.state(e.data),
            onError: () => this.job && this.ready && this.fail(),
            onAutoplayBlocked: () => this.goSilent(),
          },
        }) as PreviewYT
      })
      .catch(() => {
        if (this.host !== host) return
        this.host = null // (no connection: the next press tries again)
        div.remove()
        this.fail()
      })
  }

  /** Straight from the press. */
  open(video: string, at: number, seconds: number, hooks: PreviewHooks) {
    this.job = { video, at, seconds, hooks }
    this.want = true
    this.started = false
    this.silent = false
    this.again = false
    this.asked = performance.now()
    clearInterval(this.timer)
    this.timer = setInterval(() => this.tick(), TICK)
    if (this.ready) this.begin()
  }

  close() {
    clearInterval(this.timer)
    this.job = null
    this.want = false
    if (this.ready) this.p!.stopVideo()
  }

  /** Straight from a press on play: always asks the player again, whatever it did before. */
  play() {
    if (!this.job) return
    this.want = true
    this.asked = performance.now()
    this.again = false
    if (!this.started) this.job.hooks.report({ loading: true })
    if (!this.ready) return
    if (this.silent) this.sound()
    this.p!.playVideo()
  }

  pause() {
    this.want = false
    this.job?.hooks.report({ playing: false, loading: false })
    if (this.ready) this.p!.pauseVideo()
  }

  /** Straight from a press: the sound is allowed now. */
  sound() {
    this.silent = false
    this.job?.hooks.report({ silent: false })
    this.loud()
  }

  private loud() {
    const v = Math.round(Math.max(0, Math.min(1, this.volume())) * 100)
    if (v <= 1) return this.p!.mute()
    this.p!.unMute()
    this.p!.setVolume(v)
  }

  private begin() {
    const { video, at } = this.job!
    this.asked = performance.now()
    this.loud()
    this.p!.loadVideoById({ videoId: video, startSeconds: at })
    if (this.want) this.p!.playVideo()
  }

  /** Is the player showing this preview's video yet (not still the one before)? */
  private mine() {
    const id = this.p?.getVideoData?.()?.video_id
    return !id || id === this.job?.video
  }

  private state(s: number) {
    const j = this.job
    if (!j || !this.mine()) return
    if (s === 1) {
      if (!this.want) return this.p!.pauseVideo() // paused by you a moment ago: stay paused
      this.started = true
      j.hooks.report({ loading: false, playing: true, silent: this.silent })
    } else if (s === 2 && this.started && this.want) {
      // it stopped by itself (the browser took the sound away, say): the tick asks again
      this.started = false
      this.asked = performance.now()
      this.again = false
      this.p!.playVideo()
    } else if (s === 0 && this.started) j.hooks.ended()
  }

  private goSilent() {
    if (!this.job || !this.want || this.started || this.silent || !this.ready) return
    this.silent = true
    this.p!.mute()
    this.p!.playVideo()
  }

  private tick() {
    const j = this.job
    if (!j) return
    if (this.started && this.ready) {
      if (!this.mine()) return
      const f = Math.max(0, Math.min(1, (this.p!.getCurrentTime() - j.at) / j.seconds))
      j.hooks.report({ progress: f })
      if (f >= 1) j.hooks.ended()
      return
    }
    if (!this.want) return
    const waited = performance.now() - this.asked
    if (waited > GIVE_UP_MS) return this.fail()
    if (!this.ready) return
    const s = this.p!.getPlayerState()
    const t = this.p!.getCurrentTime()
    // (its report was missed; a time from elsewhere is still the preview before)
    if (s === 1 && this.mine() && t > j.at - 3 && t < j.at + j.seconds) return this.state(1)
    if (waited > SILENT_MS && s !== 3) this.goSilent()
    else if (waited > AGAIN_MS && !this.again) {
      this.again = true
      if (s !== 3) this.p!.playVideo()
    }
  }

  private fail() {
    this.job?.hooks.failed()
  }
}

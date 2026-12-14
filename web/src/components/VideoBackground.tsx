import { useEffect, useRef, useState } from 'react'
import { studio } from '../state/studio'
import { useStudio } from './ui'

// The song's own video plays, muted and without any of YouTube's controls, as a backdrop for
// the graph. Lemody's own audio and play / pause / seek drive it: it only ever follows.

interface YTPlayer {
  playVideo(): void
  pauseVideo(): void
  seekTo(s: number, ahead: boolean): void
  getCurrentTime(): number
  getPlayerState(): number
  setPlaybackRate(r: number): void
  getAvailablePlaybackRates(): number[]
  mute(): void
  destroy(): void
}
interface YTApi {
  Player: new (el: HTMLElement, opts: unknown) => YTPlayer
}
declare global {
  interface Window {
    YT?: YTApi
    onYouTubeIframeAPIReady?: () => void
  }
}

let apiLoad: Promise<YTApi> | null = null
function loadApi(): Promise<YTApi> {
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
    s.onerror = () => no(new Error('no video'))
    document.head.appendChild(s)
  })
  return apiLoad
}

const PLAYING = 1
/** A video this far (s) from the song is moved to it; closer than that it is left to play on. */
const DRIFT = 0.45
/** The picture is drawn this much bigger than its box, so the edges (title, logo) fall outside it. */
const CROP = 1.22

export function VideoBackground({ videoId }: { videoId: string }) {
  const s = useStudio()
  const box = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const player = useRef<YTPlayer | null>(null)
  const [shown, setShown] = useState(false)

  // the picture covers the box (16:9, scaled and centred)
  useEffect(() => {
    const el = box.current!
    const fit = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      if (!w || !h) return
      const k = Math.max(w / 16, h / 9) * CROP
      const f = host.current?.querySelector('iframe')
      if (f) {
        f.style.position = 'absolute'
        f.style.pointerEvents = 'none'
        f.style.width = `${16 * k}px`
        f.style.height = `${9 * k}px`
        f.style.left = `${(w - 16 * k) / 2}px`
        f.style.top = `${(h - 9 * k) / 2}px`
      }
    }
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    // the player swaps its element for an iframe a moment after it is made
    const mo = new MutationObserver(fit)
    mo.observe(host.current!, { childList: true })
    fit()
    return () => {
      ro.disconnect()
      mo.disconnect()
    }
  }, [videoId])

  useEffect(() => {
    let dead = false
    let timer: ReturnType<typeof setInterval> | undefined
    let lastSeek = 0
    let rateSet = 1
    const div = document.createElement('div')
    host.current!.appendChild(div)
    void loadApi()
      .then((YT) => {
        if (dead) return
        const p = new YT.Player(div, {
          videoId,
          playerVars: { controls: 0, disablekb: 1, fs: 0, modestbranding: 1, rel: 0, iv_load_policy: 3, playsinline: 1, mute: 1, cc_load_policy: 0, origin: location.origin },
          events: {
            onReady: () => {
              p.mute()
              const f = host.current?.querySelector('iframe')
              if (f) {
                f.setAttribute('tabindex', '-1')
                f.setAttribute('aria-hidden', 'true')
              }
              player.current = p
              window.dispatchEvent(new Event('resize'))
            },
            onStateChange: (e: { data: number }) => {
              if (e.data === PLAYING && !dead) {
                setShown(true)
                studio.setVideoOn(true)
              }
            },
            onError: () => {
              setShown(false)
              studio.setVideoOn(false)
            },
          },
        })
        timer = setInterval(() => {
          const pl = player.current
          if (!pl || typeof pl.getCurrentTime !== 'function') return
          const t = studio.heardTime()
          const playing = studio.snap.playing
          const state = pl.getPlayerState()
          const rate = studio.snap.speed
          if (rate !== rateSet) {
            const rates = pl.getAvailablePlaybackRates?.() ?? [1]
            pl.setPlaybackRate(rates.reduce((a, b) => (Math.abs(b - rate) < Math.abs(a - rate) ? b : a), 1))
            rateSet = rate
          }
          const drift = Math.abs(pl.getCurrentTime() - t)
          const now = performance.now()
          if (playing) {
            if (state !== PLAYING) {
              if (drift > DRIFT) pl.seekTo(t, true)
              pl.playVideo()
            } else if (drift > DRIFT && now - lastSeek > 1500) {
              lastSeek = now
              pl.seekTo(t, true)
            }
          } else {
            if (state === PLAYING) pl.pauseVideo()
            if (drift > 0.08 && now - lastSeek > 250) {
              lastSeek = now
              pl.seekTo(t, true)
            }
          }
        }, 250)
      })
      .catch(() => studio.setVideoOn(false))
    return () => {
      dead = true
      clearInterval(timer)
      studio.setVideoOn(false)
      try {
        player.current?.destroy()
      } catch {
        /* already gone */
      }
      player.current = null
      host.current?.replaceChildren()
      setShown(false)
    }
  }, [videoId])

  void s
  return (
    <div ref={box} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
      <div ref={host} className="absolute inset-0 transition-opacity duration-700" style={{ opacity: shown ? 1 : 0 }} />
      {/* the backdrop stays calm: an even dim, deeper in the middle where the graph is, and soft
          corners and edges in the site's own colour (they also cover the player's own marks) */}
      <div className="absolute inset-0 transition-opacity duration-700" style={{ opacity: shown ? 1 : 0, background: SHADE }} />
    </div>
  )
}

const BG = 'var(--bg)'
const SHADE = [
  `radial-gradient(ellipse 75% 65% at 50% 50%, color-mix(in srgb, ${BG} 74%, transparent) 0%, color-mix(in srgb, ${BG} 52%, transparent) 100%)`,
  `radial-gradient(circle at 100% 100%, ${BG} 0%, color-mix(in srgb, ${BG} 85%, transparent) 14%, transparent 38%)`,
  `radial-gradient(circle at 0% 100%, color-mix(in srgb, ${BG} 80%, transparent) 0%, transparent 30%)`,
  `radial-gradient(circle at 100% 0%, color-mix(in srgb, ${BG} 80%, transparent) 0%, transparent 30%)`,
  `radial-gradient(circle at 0% 0%, color-mix(in srgb, ${BG} 80%, transparent) 0%, transparent 30%)`,
  `linear-gradient(to bottom, ${BG} 0%, transparent 18%, transparent 80%, ${BG} 100%)`,
  `linear-gradient(to right, ${BG} 0%, transparent 16%, transparent 84%, ${BG} 100%)`, // also softens a video's own black bars
].join(',')

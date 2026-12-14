import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Pause, Play, X } from 'lucide-react'
import { loadApi, type YTPlayer } from '../audio/embed'
import { PREVIEW_SECONDS, previewStatus, stopPreview, usePreviewState } from '../lib/previewVideo'

/**
 * The preview of a song: its own video from the best part, in a small window that opens right
 * beside the button that was pressed (above it, or below when there's no room), like a picker
 * on a message. The video is shown whole, with its own marks, at a size YouTube allows for an
 * embedded player (at least 200 x 200); our pause and close sit in a strip under it, never over it.
 * It ends by itself after ten seconds.
 */
export function PreviewWindow() {
  const st = usePreviewState()
  if (!st.id || !st.video) return null
  return <Window key={st.id} video={st.video} at={st.at} anchor={st.anchor} />
}

const GAP = 10
const EDGE = 8
const BAR = 32
// as small as YouTube allows for an embedded player: at least 200 x 200 (the video is shown whole inside it)
const VIDEO_H = 200
const WIDTH = 200

/** The card the button is on (so the window clears the whole card, not just the button). */
function cardRect(el: HTMLElement): DOMRect {
  const b = el.getBoundingClientRect()
  let n: HTMLElement | null = el.parentElement
  for (let i = 0; i < 4 && n; i++, n = n.parentElement) {
    const r = n.getBoundingClientRect()
    if (r.width > b.width * 2.5 && r.height > b.height * 1.6) return r
  }
  return b
}

function Window({ video, at, anchor }: { video: string; at: number; anchor: HTMLElement | null }) {
  const host = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const player = useRef<YTPlayer | null>(null)
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState(0)
  const [pos, setPos] = useState<{ left: number; top: number; arrow: number; above: boolean; w: number } | null>(null)

  // beside the pressed button, kept there while the page scrolls
  useLayoutEffect(() => {
    const place = () => {
      const vw = window.innerWidth
      const vh = window.innerHeight
      const w = Math.min(WIDTH, vw - EDGE * 2)
      const h = VIDEO_H + BAR
      const r = anchor ? cardRect(anchor) : null
      if (!r) return setPos({ left: vw - w - EDGE, top: vh - h - EDGE, arrow: -1, above: true, w })
      const cx = r.left + r.width / 2
      const left = Math.max(EDGE, Math.min(cx - w / 2, vw - w - EDGE))
      const above = r.top - GAP - EDGE >= h || (r.bottom + GAP + h > vh - EDGE && r.top > vh - r.bottom)
      const top = above ? Math.max(EDGE, r.top - GAP - h) : Math.min(vh - h - EDGE, r.bottom + GAP)
      setPos({ left, top, arrow: Math.max(18, Math.min(w - 18, cx - left)), above, w })
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [anchor])

  // like a picker: a tap anywhere else (or Esc) closes it; another card's ▶ moves it there
  useEffect(() => {
    const away = (e: Event) => {
      const t = e.target as HTMLElement | null
      if (root.current?.contains(t) || t?.closest('[aria-label$="preview"]')) return
      stopPreview()
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && stopPreview()
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', away, true)
      document.removeEventListener('keydown', esc)
    }
  }, [])

  useEffect(() => {
    let dead = false
    let timer: ReturnType<typeof setInterval> | undefined
    const div = document.createElement('div')
    host.current!.appendChild(div)
    void loadApi()
      .then((YT) => {
        if (dead) return
        const p = new YT.Player(div, {
          videoId: video,
          width: '100%',
          height: '100%',
          playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, iv_load_policy: 3, playsinline: 1, start: at, end: at + PREVIEW_SECONDS + 1, origin: location.origin },
          events: {
            onReady: () => {
              player.current = p
              p.playVideo()
            },
            onStateChange: (e: { data: number }) => {
              if (e.data === 1) {
                if (!want.current) return void p.pauseVideo() // paused by you a moment ago: stay paused
                setPlaying(true)
                previewStatus({ loading: false, playing: true })
              } else if (e.data === 2) {
                if (want.current) return void p.playVideo() // (a hiccup, not you): carry on
                setPlaying(false)
              }
              else if (e.data === 0) stopPreview()
            },
            onError: () => {
              previewStatus({ error: 'This video can’t be played here.', loading: false, playing: false })
              stopPreview()
            },
            onAutoplayBlocked: () => previewStatus({ loading: false }),
          },
        })
        timer = setInterval(() => {
          const pl = player.current
          if (!pl || typeof pl.getCurrentTime !== 'function') return
          const f = Math.max(0, Math.min(1, (pl.getCurrentTime() - at) / PREVIEW_SECONDS))
          setProgress(f)
          previewStatus({ progress: f })
          if (f >= 1) stopPreview()
        }, 200)
      })
      .catch(() => stopPreview())
    return () => {
      dead = true
      clearInterval(timer)
      try {
        player.current?.destroy()
      } catch {
        /* already gone */
      }
      player.current = null
    }
  }, [video, at])

  // one press, one change: it goes by what you asked for, not by the player's last (slow) report
  const want = useRef(true)
  const toggle = () => {
    const p = player.current
    if (!p) return
    want.current = !want.current
    setPlaying(want.current)
    if (want.current) p.playVideo()
    else p.pauseVideo()
  }

  // (drawn at once, off screen, so the player has its place while the position is worked out)
  const at0 = pos ?? { left: -9999, top: 0, arrow: -1, above: true, w: 320 }
  return (
    <div ref={root} className="preview-in fixed z-50" style={{ left: at0.left, top: at0.top, width: at0.w, transformOrigin: at0.above ? 'bottom' : 'top' }}>
      <div className="rounded-2xl overflow-hidden bg-bg ring-1 ring-line shadow-2xl"
        style={{ boxShadow: '0 18px 50px -12px rgb(0 0 0 / .55), 0 0 0 1px color-mix(in srgb, var(--main) 14%, transparent)' }}>
        <div className="relative" style={{ height: VIDEO_H }}>
          <div ref={host} className="absolute inset-0 bg-black [&_iframe]:absolute [&_iframe]:inset-0 [&_iframe]:w-full [&_iframe]:h-full" />
          {/* the edge where the video meets the strip fades away instead of cutting */}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-3" style={{ background: 'linear-gradient(to bottom, transparent, color-mix(in srgb, var(--bg) 55%, black))' }} />
        </div>
        {/* our controls: under the video, never over it. No line: the strip itself fills with a
            soft gradient of the theme colour as the ten seconds pass */}
        <div className="relative flex items-center justify-between px-2.5 overflow-hidden"
          style={{ height: BAR, background: 'color-mix(in srgb, var(--bg) 55%, black)' }}>
          <div aria-hidden className="absolute inset-y-0 left-0 transition-[width] duration-200 ease-linear"
            style={{ width: `${progress * 100}%`, background: 'linear-gradient(90deg, rgb(255 255 255 / .02), rgb(255 255 255 / .12))' }} />
          <button type="button" onClick={toggle} aria-label={playing ? 'pause the preview' : 'play the preview'}
            style={{ background: 'linear-gradient(145deg, color-mix(in srgb, var(--main) 78%, white) 0%, var(--main) 48%, color-mix(in srgb, var(--main) 62%, black) 100%)', boxShadow: '0 2px 8px -2px color-mix(in srgb, var(--main) 70%, transparent), inset 0 1px 0 rgb(255 255 255 / .28)' }}
            className="relative shrink-0 w-6 h-6 rounded-full text-bg flex items-center justify-center hover:brightness-110 active:scale-95 transition-all">
            {playing ? <Pause size={11} /> : <Play size={11} className="ml-0.5" />}
          </button>
          <button type="button" onClick={stopPreview} aria-label="close the preview"
            style={{ background: 'linear-gradient(145deg, color-mix(in srgb, var(--text) 16%, transparent), color-mix(in srgb, var(--text) 7%, transparent))' }}
            className="relative shrink-0 w-6 h-6 rounded-full text-sub flex items-center justify-center hover:text-text active:scale-95 transition-all">
            <X size={12} />
          </button>
        </div>
      </div>
      {at0.arrow >= 0 && (
        <span aria-hidden className="absolute w-3 h-3 rotate-45 bg-bg ring-1 ring-line"
          style={{ left: at0.arrow - 6, [at0.above ? 'bottom' : 'top']: -5, clipPath: at0.above ? 'polygon(100% 0, 100% 100%, 0 100%)' : 'polygon(0 0, 100% 0, 0 100%)' }} />
      )}
    </div>
  )
}

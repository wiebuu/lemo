import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LoaderCircle, Pause, Play, X } from 'lucide-react'
import { loadApi, type YTPlayer } from '../audio/embed'
import { useSong } from '../state/library'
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
  return <Window key={st.id} id={st.id} loading={st.loading} video={st.video} at={st.at} anchor={st.anchor} />
}

const GAP = 12
const EDGE = 8
const BAR = 44
// as small as YouTube allows for an embedded player: at least 200 x 200 (the video is shown whole inside it)
const VIDEO_H = 200
const WIDTH = 200
// always dark, in light themes too: it is a small screen, and the video belongs on black
const INK = '#0f1113'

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

function Window({ id, loading, video, at, anchor }: { id: string; loading: boolean; video: string; at: number; anchor: HTMLElement | null }) {
  const song = useSong(id)
  const host = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const player = useRef<YTPlayer | null>(null)
  const [playing, setPlaying] = useState(false)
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
  const at0 = pos ?? { left: -9999, top: 0, arrow: -1, above: true, w: WIDTH }
  return (
    <div ref={root} className="preview-in fixed z-[95]"
      style={{ left: at0.left, top: at0.top, width: at0.w, transformOrigin: `${Math.max(0, at0.arrow)}px ${at0.above ? '100%' : '0'}`, filter: 'drop-shadow(0 14px 28px rgb(0 0 0 / .45)) drop-shadow(0 2px 6px rgb(0 0 0 / .3))' }}>
      <div className="relative rounded-[14px] overflow-hidden" style={{ background: INK }}>
        <div className="relative" style={{ height: VIDEO_H }}>
          <div ref={host} className="absolute inset-0 bg-black [&_iframe]:absolute [&_iframe]:inset-0 [&_iframe]:w-full [&_iframe]:h-full" />
          {/* the video eases into the strip instead of ending on a hard line */}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 -bottom-px h-4"
            style={{ background: `linear-gradient(to top, ${INK}, color-mix(in srgb, ${INK} 55%, transparent) 40%, transparent)` }} />
        </div>
        {/* our controls: under the video, never over it */}
        <div className="flex items-center gap-2 pl-2.5 pr-1.5" style={{ height: BAR }}>
          <button type="button" onClick={toggle} aria-label={playing ? 'pause the preview' : 'play the preview'}
            className="bg-grad shrink-0 w-7 h-7 rounded-full text-bg flex items-center justify-center hover:brightness-110 active:scale-95 transition">
            {loading && !playing ? <LoaderCircle size={13} className="animate-spin" />
              : playing ? <Pause size={12} fill="currentColor" strokeWidth={0} /> : <Play size={12} fill="currentColor" strokeWidth={0} className="ml-px" />}
          </button>
          <div className="flex-1 min-w-0 leading-tight">
            <div className="truncate text-[11.5px] font-medium text-white/95">{song?.title ?? 'Preview'}</div>
            {song?.artist && <div className="truncate text-[10px] text-white/50 mt-px">{song.artist}</div>}
          </div>
          <button type="button" onClick={stopPreview} aria-label="close the preview"
            className="shrink-0 w-7 h-7 rounded-full text-white/45 flex items-center justify-center hover:text-white hover:bg-white/10 active:scale-95 transition">
            <X size={14} />
          </button>
        </div>
        {/* one hairline all round, over the video's edge too, so the card reads as one piece on any page */}
        <div aria-hidden className="pointer-events-none absolute inset-0 rounded-[14px]" style={{ boxShadow: 'inset 0 0 0 1px rgb(255 255 255 / .09)' }} />
      </div>
      {at0.arrow >= 0 && (
        <svg aria-hidden width="16" height="7" viewBox="0 0 16 7" className="absolute"
          style={{ left: at0.arrow - 8, [at0.above ? 'bottom' : 'top']: -6.5, transform: at0.above ? undefined : 'rotate(180deg)' }}>
          <path d="M0 0h16c-3 0-4.6 1.6-6.1 4.2C9 5.900 8.600 6.500 8 6.500s-1-.6-1.900-2.300C4.600 1.600 3 0 0 0z" fill={at0.above ? INK : '#000'} />
        </svg>
      )}
    </div>
  )
}

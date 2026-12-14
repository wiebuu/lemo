import { useEffect, useRef, useState } from 'react'
import { Pause, Play, X } from 'lucide-react'
import { loadApi, type YTPlayer } from '../audio/embed'
import { PREVIEW_SECONDS, previewStatus, stopPreview, usePreviewState } from '../lib/previewVideo'
import { usePhone } from './ui'

/**
 * The preview of a song: its own video from the best part, in a small window in a corner of the
 * screen that the pressed button does not cover. Pause and close are always on it; it ends by
 * itself after ten seconds.
 */
export function PreviewWindow() {
  const st = usePreviewState()
  const phone = usePhone()
  if (!st.id || !st.video) return null
  return <Window key={st.id} video={st.video} at={st.at} anchor={st.anchor} phone={phone} />
}

const MARGIN = 12

function Window({ video, at, anchor, phone }: { video: string; at: number; anchor: { x: number; y: number; w: number; h: number } | null; phone: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const player = useRef<YTPlayer | null>(null)
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState(0)
  const W = phone ? 168 : 224
  const H = Math.round((W * 9) / 16)

  // a corner the pressed button is not in (bottom right if it is free)
  const corner = (() => {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const spots = [
      { right: MARGIN, bottom: MARGIN, x: vw - W - MARGIN, y: vh - H - MARGIN },
      { left: MARGIN, bottom: MARGIN, x: MARGIN, y: vh - H - MARGIN },
      { right: MARGIN, top: MARGIN + 52, x: vw - W - MARGIN, y: MARGIN + 52 },
      { left: MARGIN, top: MARGIN + 52, x: MARGIN, y: MARGIN + 52 },
    ]
    const free = (s: { x: number; y: number }) =>
      !anchor || s.x + W < anchor.x - 8 || s.x > anchor.x + anchor.w + 8 || s.y + H < anchor.y - 8 || s.y > anchor.y + anchor.h + 8
    const { x: _x, y: _y, ...pos } = spots.find(free) ?? spots[0]
    return pos
  })()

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
          playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, modestbranding: 1, rel: 0, iv_load_policy: 3, playsinline: 1, start: at, end: at + PREVIEW_SECONDS + 1, origin: location.origin },
          events: {
            onReady: () => {
              player.current = p
              const f = host.current?.querySelector('iframe')
              if (f) {
                f.style.position = 'absolute'
                f.style.pointerEvents = 'none'
                f.style.width = '100%'
                f.style.height = '100%'
              }
              p.playVideo()
            },
            onStateChange: (e: { data: number }) => {
              if (e.data === 1) {
                setPlaying(true)
                previewStatus({ loading: false, playing: true })
              } else if (e.data === 2) {
                setPlaying(false)
              } else if (e.data === 0) stopPreview()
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

  const toggle = () => {
    const p = player.current
    if (!p) return
    if (p.getPlayerState() === 1) p.pauseVideo()
    else p.playVideo()
  }

  return (
    <div className="preview-in fixed z-50 rounded-xl overflow-hidden shadow-2xl bg-bg ring-1 ring-line" style={{ width: W, height: H, ...corner }}>
      <div ref={host} className="absolute inset-0 pointer-events-none" />
      {/* a soft shade at the bottom (where the controls are) and round the corners */}
      <div aria-hidden className="absolute inset-0 pointer-events-none"
        style={{ background: 'linear-gradient(to top, color-mix(in srgb, var(--bg) 85%, transparent) 0%, transparent 45%), radial-gradient(circle at 100% 100%, color-mix(in srgb, var(--bg) 55%, transparent) 0%, transparent 28%)' }} />
      <button type="button" onClick={toggle} aria-label={playing ? 'pause the preview' : 'play the preview'}
        className="absolute left-1.5 bottom-2 w-7 h-7 rounded-full bg-bg/70 text-text flex items-center justify-center hover:bg-main hover:text-bg transition-colors">
        {playing ? <Pause size={13} /> : <Play size={13} className="ml-0.5" />}
      </button>
      <button type="button" onClick={stopPreview} aria-label="close the preview"
        className="absolute right-1 top-1 w-6 h-6 rounded-full bg-bg/60 text-sub flex items-center justify-center hover:text-text">
        <X size={13} />
      </button>
      <div aria-hidden className="absolute left-0 right-0 bottom-0 h-[3px] bg-text/10">
        <div className="h-full bg-main" style={{ width: `${progress * 100}%` }} />
      </div>
    </div>
  )
}

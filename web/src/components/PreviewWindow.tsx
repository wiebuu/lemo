import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LoaderCircle, Pause, Play, VolumeX, X } from 'lucide-react'
import { useSong } from '../state/library'
import { useStudio } from './ui'
import { firstPreview, previewPlayer, setPreviewVolume, stopPreview, usePreviewState, type PreviewState } from '../lib/previewVideo'

/**
 * The preview of a song: its own video from the best part, in a small window that opens right
 * beside the button that was pressed (above it, or below when there's no room), like a picker
 * on a message. The video is shown whole, with its own marks, at a size YouTube allows for an
 * embedded player (at least 200 x 200); our pause and close sit in a strip under it, never over it.
 * It ends by itself after ten seconds.
 */
export function PreviewWindow() {
  const st = usePreviewState()
  const volume = useStudio().settings.backingVolume
  setPreviewVolume(volume)
  // the player is made at the first sign of someone using the page (before any ▶ is pressed) and kept
  const [warm, setWarm] = useState(false)
  useEffect(() => {
    if (warm) return
    if (st.id) return setWarm(true) // (pressed first thing: keep the player from now on)
    const signs = ['pointermove', 'pointerdown', 'touchstart', 'scroll', 'keydown'] as const
    const wake = () => firstPreview() && setWarm(true)
    signs.forEach((s) => window.addEventListener(s, wake, { capture: true, passive: true }))
    return () => signs.forEach((s) => window.removeEventListener(s, wake, { capture: true }))
  }, [warm, st.id])
  if (!warm && !st.id) return null
  return <Window st={st} />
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

/** The box the card is shown in: its nearest sideways-clipping parent, else the whole width. */
function clipBox(el: HTMLElement, vw: number): { left: number; right: number } {
  for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
    const o = getComputedStyle(n).overflowX
    if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') {
      const r = n.getBoundingClientRect()
      if (r.width > 120) return { left: Math.max(0, r.left), right: Math.min(vw, r.right) }
    }
  }
  return { left: 0, right: vw }
}

function Window({ st }: { st: PreviewState }) {
  const { id, loading, playing, silent, anchor } = st
  const open = !!id
  const song = useSong(id ?? '')
  const host = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number; arrow: number; above: boolean; w: number } | null>(null)

  // beside the pressed button, kept there while the page scrolls
  useLayoutEffect(() => {
    if (!open) return setPos(null)
    const place = () => {
      if (anchor && !anchor.isConnected) return // (the list was redrawn: stay where it is)
      const vw = window.innerWidth
      const vh = window.innerHeight
      const w = Math.min(WIDTH, vw - EDGE * 2)
      const h = VIDEO_H + BAR
      const r = anchor ? cardRect(anchor) : null
      if (!r) return setPos({ left: vw - w - EDGE, top: vh - h - EDGE, arrow: -1, above: true, w })
      // never outside the column the card is in: a shelf scrolled sideways hides its card, and the window stays inside it
      const box = clipBox(anchor!, vw)
      const cx = Math.max(box.left + 18, Math.min(r.left + r.width / 2, box.right - 18))
      const left = Math.max(EDGE, box.left, Math.min(cx - w / 2, vw - w - EDGE, box.right - w))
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
  }, [anchor, open])

  // like a picker: a tap anywhere else (or Esc) closes it; another card's ▶ moves it there
  useEffect(() => {
    if (!open) return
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
  }, [open])

  useEffect(() => previewPlayer.attach(host.current!, st.video ?? firstPreview() ?? ''), [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // it pops up at each card it opens beside
  useLayoutEffect(() => {
    if (!id || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    root.current!.animate([{ opacity: 0, transform: 'translateY(8px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' })
  }, [id])

  // the button does what it shows: pause while it plays, otherwise play (again, if it didn't start)
  const toggle = () => (playing ? previewPlayer.pause() : previewPlayer.play())

  // (kept off screen while there is nothing to show, so the player is ready for the next press)
  const at0 = pos ?? { left: -9999, top: 0, arrow: -1, above: true, w: WIDTH }
  return (
    <div ref={root} inert={!open} aria-hidden={!open} className="fixed z-[95]"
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
          {silent && playing && (
            <button type="button" onClick={() => previewPlayer.sound()} aria-label="turn on the sound of the preview"
              className="shrink-0 w-7 h-7 rounded-full text-white flex items-center justify-center bg-white/15 active:scale-95 transition"><VolumeX size={14} /></button>
          )}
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

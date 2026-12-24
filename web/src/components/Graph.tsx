import { useEffect, useRef, type ReactNode } from 'react'
import { GraphRenderer } from '../render/graph'
import { studio } from '../state/studio'
import { BusyCard, cx, useStudio } from './ui'
import { Problem } from './Problem'
import { attachPinch } from './ViewControls'

/**
 * hidden (lyrics only): the canvas fades out but keeps drawing and scoring underneath;
 * `overlay` takes its place, under the loading card.
 */
export function Graph({ onImport, hidden, overlay }: { onImport: () => void; hidden?: boolean; overlay?: ReactNode }) {
  const s = useStudio()
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const renderer = useRef<GraphRenderer | null>(null)

  useEffect(() => {
    const r = new GraphRenderer(canvas.current!)
    renderer.current = r
    const ro = new ResizeObserver(([e]) => {
      r.resize(e.contentRect.width, e.contentRect.height)
      studio.redraw() // a new size wipes the canvas: painted again before the browser shows it, or the graph blinks
    })
    ro.observe(wrap.current!)
    studio.attachRenderer(r)
    return () => {
      ro.disconnect()
      studio.attachRenderer(null)
    }
  }, [])

  useEffect(() => {
    const el = wrap.current!
    // Swipe left/right (or shift+wheel) scrolls through the song; pinch / ⌘+wheel
    // zooms time; ⌥+wheel zooms pitch. Plain vertical scrolling is left to the page.
    const onWheel = (e: WheelEvent) => {
      const st = studio.snap.settings
      const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        const pps = Math.max(40, Math.min(500, st.pxPerSec * (e.deltaY > 0 ? 0.92 : 1.08)))
        studio.updateSettings({ pxPerSec: Math.round(pps) })
      } else if (e.altKey) {
        e.preventDefault()
        const span = Math.max(8, Math.min(40, st.semitoneSpan + Math.sign(e.deltaY || e.deltaX) * 2))
        studio.updateSettings({ semitoneSpan: span })
      } else if (horizontal && studio.snap.track && !studio.snap.settings.lyricsOnly) {
        e.preventDefault()
        const px = e.deltaX || e.deltaY
        studio.scrollBy((px * (e.deltaMode === 1 ? 16 : 1)) / st.pxPerSec)
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    // Phones: pinch to zoom — fingers apart shows less time and fewer notes (bigger),
    // together shows more.
    let base = { px: 140, span: 16 }
    const offPinch = attachPinch(
      el,
      () => {
        const st = studio.snap.settings
        base = { px: st.pxPerSec, span: st.semitoneSpan }
        return 1
      },
      (ratio) => {
        if (studio.snap.settings.lyricsOnly) return
        dragged.current = true // a pinch never also jumps the song
        studio.updateSettings({
          pxPerSec: Math.round(Math.max(40, Math.min(500, base.px * ratio))),
          semitoneSpan: Math.round(Math.max(8, Math.min(40, base.span / ratio))),
        })
      },
    )
    return () => {
      el.removeEventListener('wheel', onWheel)
      offPinch()
    }
  }, [])

  // Touch: drag sideways to move through the song; a tap (no drag) jumps there.
  const drag = useRef<{ x: number; moved: boolean } | null>(null)
  const dragged = useRef(false)
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' || !s.track || hidden) return
    drag.current = { x: e.clientX, moved: false }
    dragged.current = false
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    if (!d.moved && Math.abs(dx) < 8) return
    d.moved = true
    dragged.current = true
    d.x = e.clientX
    studio.scrollBy(-dx / s.settings.pxPerSec)
  }
  const onPointerUp = () => {
    drag.current = null
  }

  const onClick = (e: React.MouseEvent) => {
    const r = renderer.current
    if (dragged.current) {
      dragged.current = false
      return
    }
    if (!r || !s.track || hidden) return
    const rect = wrap.current!.getBoundingClientRect()
    studio.seek(r.timeAtX(e.clientX - rect.left, { time: studio.heardTime(), pxPerSec: s.settings.pxPerSec }))
  }

  const noMelody = s.track && s.track.notes.length === 0 && !s.track.contour
  return (
    <div
      ref={wrap}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{ touchAction: 'none' }}
      className={cx('relative w-full flex-1 min-h-[110px] short:min-h-[80px] select-none', !hidden && 'cursor-crosshair')}
      aria-label="pitch graph: click to jump, scroll to zoom"
    >
      <canvas ref={canvas} className={cx('absolute inset-0 w-full h-full transition-opacity duration-500', hidden && 'opacity-0')} />
      {overlay}
      {/* the key to the two lines, in the free strip under them */}
      {s.track && !noMelody && !hidden && (
        <div className="absolute bottom-0 right-0 flex items-center gap-3 text-[11px] leading-[18px] text-sub over-video pointer-events-none" aria-hidden>
          <span className="flex items-center gap-1.5"><span className="legend-you w-3.5 h-[3px] rounded-full bg-voice" />You</span>
          <span className="flex items-center gap-1.5"><span className="legend-ref w-3.5 h-[3px] rounded-full bg-text/60" />Original</span>
        </div>
      )}
      {noMelody && !hidden && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-sub text-center px-6 pointer-events-none">
          This song has no melody to follow yet.
          <button
            type="button"
            className="pointer-events-auto h-9 px-3 text-[13px] font-medium text-text hover:text-main"
            onClick={(e) => {
              e.stopPropagation()
              onImport()
            }}
          >
            Import one
          </button>
        </div>
      )}
      <Problem onPick={onImport} />
      {s.busy && (
        <div className="absolute inset-0 flex items-center justify-center bg-bg/60">
          <BusyCard label={s.busy} progress={s.busyProgress} />
        </div>
      )}
    </div>
  )
}

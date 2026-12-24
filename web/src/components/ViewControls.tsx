import { useEffect, type CSSProperties, type RefObject } from 'react'
import { ALargeSmall, Captions, ChartSpline } from 'lucide-react'
import { LYRICS_SCALE } from '../state/persist'
import { studio } from '../state/studio'
import { Tip, useStudio } from './ui'

const clampScale = (v: number) => Math.round(Math.min(LYRICS_SCALE.max, Math.max(LYRICS_SCALE.min, v)) * 100) / 100
const pct = (v: number) => `${Math.round(v * 100)}%`

/** On the results: the graph, or the lyrics on their own. */
export function StageToggle() {
  const lyricsOnly = useStudio().settings.lyricsOnly
  const Icon = lyricsOnly ? ChartSpline : Captions
  return (
    <Tip tip={lyricsOnly ? 'Show the graph' : 'Lyrics only'}>
      <button type="button" aria-pressed={lyricsOnly} aria-label={lyricsOnly ? 'show the graph' : 'lyrics only'}
        onClick={() => studio.updateSettings({ lyricsOnly: !lyricsOnly })}
        className="w-9 h-9 rounded-full flex items-center justify-center text-sub hover:text-text hover:bg-sub-alt transition-colors">
        <Icon size={18} />
      </button>
    </Tip>
  )
}

/** The lyrics' size (or: pinch them). */
export function LyricsSize() {
  const v = useStudio().settings.lyricsScale
  const fill = ((v - LYRICS_SCALE.min) / (LYRICS_SCALE.max - LYRICS_SCALE.min)) * 100
  return (
    <div className="px-2 flex items-center gap-2.5 h-9">
      <ALargeSmall size={14} className="text-sub shrink-0" />
      <input type="range" min={LYRICS_SCALE.min} max={LYRICS_SCALE.max} step={LYRICS_SCALE.step} value={v} aria-label="lyrics size"
        className="speed-range flex-1 min-w-0" style={{ '--fill': `${fill}%` } as CSSProperties}
        onChange={(e) => studio.updateSettings({ lyricsScale: clampScale(Number(e.target.value)) })} />
      <ALargeSmall size={20} className="text-sub shrink-0" />
      <button type="button" disabled={v === 1} onClick={() => studio.updateSettings({ lyricsScale: 1 })} aria-label="normal size"
        className="w-10 text-right text-[12.5px] tabular-nums text-text">{pct(v)}</button>
    </div>
  )
}

/**
 * Pinch (two fingers) or ⌘ / ctrl + scroll (a trackpad pinch) over `ref` to make the
 * lyrics bigger or smaller, within LYRICS_SCALE.
 */
export function useLyricsPinch(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const set = (v: number) => {
      const next = clampScale(v)
      if (next !== studio.snap.settings.lyricsScale) studio.updateSettings({ lyricsScale: next })
    }
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      e.stopPropagation() // not the graph's time zoom underneath
      set(studio.snap.settings.lyricsScale * Math.exp(-e.deltaY * 0.01))
    }
    return attachPinch(el, () => studio.snap.settings.lyricsScale, set, onWheel)
  }, [ref])
}

/** Two-finger pinch on an element: `apply(start × ratio)` as the fingers move apart / together. */
export function attachPinch(el: HTMLElement, start: () => number, apply: (v: number) => void, onWheel?: (e: WheelEvent) => void) {
  const touches = new Map<number, { x: number; y: number }>()
  let base: { dist: number; value: number } | null = null
  const dist = () => {
    const [a, b] = [...touches.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  const down = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (touches.size === 2) base = { dist: Math.max(20, dist()), value: start() }
  }
  const move = (e: PointerEvent) => {
    if (!touches.has(e.pointerId)) return
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (base && touches.size === 2) {
      e.stopPropagation()
      apply(base.value * (dist() / base.dist))
    }
  }
  const up = (e: PointerEvent) => {
    touches.delete(e.pointerId)
    if (touches.size < 2) base = null
  }
  el.addEventListener('pointerdown', down)
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', up)
  if (onWheel) el.addEventListener('wheel', onWheel, { passive: false })
  return () => {
    el.removeEventListener('pointerdown', down)
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', up)
    el.removeEventListener('pointercancel', up)
    if (onWheel) el.removeEventListener('wheel', onWheel)
  }
}

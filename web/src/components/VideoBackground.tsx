import { useEffect, useRef, useState } from 'react'
import type { EmbedAudio } from '../audio/embed'
import { studio } from '../state/studio'

/**
 * The song's own video: it is where the music comes from (audio/embed.ts), and it plays
 * behind the graph as the backdrop. It has none of YouTube's controls on show — Lemody's play,
 * pause and seek drive it — and it is softly shaded so the graph's lines stand out.
 */
export function VideoBackground({ embed, visible }: { embed: EmbedAudio; visible: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(false)

  // the picture covers the box (16:9, scaled and centred)
  useEffect(() => {
    const el = box.current!
    const fit = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      const f = host.current?.querySelector('iframe')
      if (!w || !h || !f) return
      const k = Math.max(w / 16, h / 9) * CROP
      f.style.position = 'absolute'
      f.style.pointerEvents = 'none'
      f.style.width = `${16 * k}px`
      f.style.height = `${9 * k}px`
      f.style.left = `${(w - 16 * k) / 2}px`
      f.style.top = `${(h - 9 * k) / 2}px`
      f.setAttribute('tabindex', '-1')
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
  }, [embed])

  useEffect(() => {
    embed.attach(host.current!)
    embed.onPicture = (on) => {
      setShown(on)
      studio.setVideoOn(on)
    }
    return () => {
      embed.onPicture = null
      studio.setVideoOn(false)
    }
  }, [embed])

  const on = shown && visible
  return (
    <div ref={box} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
      <div ref={host} className="absolute inset-0 transition-opacity duration-700" style={{ opacity: on ? 1 : 0 }} />
      {/* the backdrop stays calm: an even dim, deeper in the middle where the graph is, and soft
          corners and edges in the site's own colour */}
      <div className="absolute inset-0 transition-opacity duration-700" style={{ opacity: on ? 1 : 0, background: SHADE }} />
    </div>
  )
}

/** The picture is drawn a little bigger than its box, so the very edges fall outside it. */
const CROP = 1.12
const BG = 'var(--bg)'
const SHADE = [
  `radial-gradient(ellipse 75% 65% at 50% 50%, color-mix(in srgb, ${BG} 68%, transparent) 0%, color-mix(in srgb, ${BG} 46%, transparent) 100%)`,
  `radial-gradient(circle at 100% 100%, ${BG} 0%, color-mix(in srgb, ${BG} 80%, transparent) 14%, transparent 34%)`,
  `radial-gradient(circle at 0% 100%, color-mix(in srgb, ${BG} 75%, transparent) 0%, transparent 28%)`,
  `radial-gradient(circle at 100% 0%, color-mix(in srgb, ${BG} 75%, transparent) 0%, transparent 28%)`,
  `radial-gradient(circle at 0% 0%, color-mix(in srgb, ${BG} 75%, transparent) 0%, transparent 28%)`,
  `linear-gradient(to bottom, ${BG} 0%, transparent 16%, transparent 82%, ${BG} 100%)`,
  `linear-gradient(to right, ${BG} 0%, transparent 14%, transparent 86%, ${BG} 100%)`, // also softens a video's own black bars
].join(',')

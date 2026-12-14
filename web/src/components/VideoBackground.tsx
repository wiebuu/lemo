import { useEffect, useRef, useState } from 'react'
import type { EmbedAudio } from '../audio/embed'
import { studio } from '../state/studio'

/**
 * The song's own video: it is where the music comes from (audio/embed.ts), and it plays as the
 * backdrop. It has none of YouTube's controls on show: Lemody's play, pause and seek drive it.
 *
 * Computer: the video fills the whole screen behind everything (the settings, the graph, the
 * lyrics and the player sit over it), shaded so they stand out.
 * Phone: the video is fitted to the screen's width (nothing cut off at the sides), centred
 * behind the graph, with a soft shade at its left and right edges only.
 */
export function VideoBackground({ embed, visible, phone }: { embed: EmbedAudio; visible: boolean; phone: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const el = box.current!
    const fit = () => {
      const f = host.current?.querySelector('iframe')
      if (!f) return
      const w = window.innerWidth
      let h = window.innerHeight
      let k: number
      if (phone) {
        // the graph's own box: the video sits in the middle of it, as wide as the screen
        const g = document.querySelector('[data-stage-graph]')?.getBoundingClientRect()
        if (g) {
          h = g.height
          el.style.top = `${g.top}px`
          el.style.height = `${g.height}px`
        }
        k = w / 16
      } else {
        k = Math.max(w / 16, h / 9)
        el.style.top = '0px'
        el.style.height = '100%'
      }
      f.style.position = 'absolute'
      f.style.pointerEvents = 'none'
      f.style.width = `${16 * k}px`
      f.style.height = `${9 * k}px`
      f.style.left = `${(w - 16 * k) / 2}px`
      f.style.top = `${(h - 9 * k) / 2}px`
      f.setAttribute('tabindex', '-1')
    }
    const ro = new ResizeObserver(fit)
    ro.observe(document.documentElement)
    const g = document.querySelector('[data-stage-graph]')
    if (g) ro.observe(g)
    // the player swaps its element for an iframe a moment after it is made
    const mo = new MutationObserver(fit)
    mo.observe(host.current!, { childList: true })
    const poll = setInterval(fit, 800) // the graph's place moves as the options fold away
    fit()
    return () => {
      ro.disconnect()
      mo.disconnect()
      clearInterval(poll)
    }
  }, [embed, phone])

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
    <div ref={box} aria-hidden className="pointer-events-none fixed inset-x-0 top-0 -z-10 overflow-hidden">
      <div ref={host} className="absolute inset-0 transition-opacity duration-700" style={{ opacity: on ? 1 : 0 }} />
      <div className="absolute inset-0 transition-opacity duration-700" style={{ opacity: on ? 1 : 0, background: phone ? SHADE_PHONE : SHADE_SCREEN }} />
    </div>
  )
}

const BG = 'var(--bg)'
const mix = (pct: number) => `color-mix(in srgb, ${BG} ${pct}%, transparent)`
/** Computer: an even dim, a little deeper where the graph is, darker under the lyrics and player, and a light corner. */
const SHADE_SCREEN = [
  `linear-gradient(to bottom, ${mix(82)} 0%, transparent 14%, transparent 62%, ${mix(70)} 82%, ${mix(92)} 100%)`,
  `radial-gradient(circle at 100% 100%, ${mix(60)} 0%, transparent 20%)`,
  `radial-gradient(ellipse 80% 70% at 50% 42%, ${mix(54)} 0%, ${mix(38)} 100%)`,
].join(',')
/** Phone: only the left and right edges are softened; nothing at the top or bottom. */
const SHADE_PHONE = [
  `linear-gradient(to right, ${BG} 0%, transparent 12%, transparent 88%, ${BG} 100%)`,
  `linear-gradient(${mix(46)}, ${mix(46)})`,
].join(',')

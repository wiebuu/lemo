import { useEffect, useRef, useState } from 'react'
import type { EmbedAudio } from '../audio/embed'
import { studio } from '../state/studio'
import { backdropBrightness, isLight, bgLight } from '../lib/backdropLight'
import { useStudio } from './ui'

/**
 * The song's own video: it is where the music comes from (audio/embed.ts), and it is the
 * backdrop. It has none of YouTube's controls on show: Lemody's play, pause and seek drive it.
 *
 * Computer: the video fills the whole screen behind everything (the settings, the graph, the
 * lyrics and the player sit over it), shaded so they stand out.
 * Phone: the video sits above the graph, as wide as the screen (nothing cut off), rounded, shown
 * (paused) from the moment the song opens.
 */
export function VideoBackground({ embed, visible, phone }: { embed: EmbedAudio; visible: boolean; phone: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(false)
  const track = useStudio().track?.id

  // computer: how light the picture is under the graph, so its lines can turn dark over it
  useEffect(() => {
    if (phone || !track?.startsWith('yt-')) return void studio.setBackdropLight(false)
    let live = true
    studio.setBackdropLight(false)
    void backdropBrightness(track.slice(3)).then((b) => live && studio.setBackdropLight(isLight(b, bgLight())))
    return () => {
      live = false
      studio.setBackdropLight(false)
    }
  }, [track, phone])

  useEffect(() => {
    const el = box.current!
    const fit = () => {
      const f = host.current?.querySelector('iframe')
      if (!f) return
      const w = el.clientWidth
      const h = el.clientHeight
      if (!w || !h) return
      const k = Math.max(w / 16, h / 9)
      f.style.position = 'absolute'
      f.style.pointerEvents = 'none'
      f.style.width = `${16 * k}px`
      // taller than the picture: YouTube's title bar, buttons and logo sit in the black above and below it, out of sight
      f.style.height = `${9 * k + 2 * CHROME}px`
      f.style.left = `${(w - 16 * k) / 2}px`
      f.style.top = `${(h - 9 * k) / 2 - CHROME}px`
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
  }, [embed, phone])

  useEffect(() => {
    embed.attach(host.current!)
    embed.onPicture = (on) => {
      setShown(on)
      studio.setVideoOn(on && !phone) // behind the graph (computer): the graph draws only its lines
    }
    return () => {
      embed.onPicture = null
      studio.setVideoOn(false)
    }
  }, [embed, phone])

  // phones: the picture is there from the start (paused, before the song plays); the computer's backdrop waits for the first frame
  const on = (shown || phone) && visible
  return (
    <div
      ref={box}
      aria-hidden
      className={phone
        ? `pointer-events-none relative w-full shrink-0 ${visible ? 'aspect-video max-h-[60vw] opacity-100' : 'max-h-0 opacity-0'}`
        : 'pointer-events-none fixed inset-0 -z-10 overflow-hidden'}
    >
      {phone ? (
        // a rounded picture with a faint glow of the theme colour
        <div className="absolute inset-0 rounded-2xl overflow-hidden transition-opacity duration-700"
          style={{ opacity: on ? 1 : 0, boxShadow: '0 0 36px -6px color-mix(in srgb, var(--main) 22%, transparent)' }}>
          <div ref={host} className="absolute inset-0" />
        </div>
      ) : (
        <>
          <div ref={host} className="absolute inset-0 transition-opacity duration-700" style={{ opacity: on ? 1 : 0 }} />
          <div className="absolute inset-0 transition-opacity duration-700" style={{ opacity: on ? 1 : 0, background: SHADE_SCREEN }} />
        </>
      )}
    </div>
  )
}

/** Room above and below the picture for the player's own controls to sit out of view. */
const CHROME = 72
const BG = 'var(--bg)'
const mix = (pct: number) => `color-mix(in srgb, ${BG} ${pct}%, transparent)`
/** Computer: an even dim, a little deeper where the graph is, darker under the lyrics and player, and a light corner. */
const SHADE_SCREEN = [
  `linear-gradient(to bottom, ${mix(82)} 0%, transparent 14%, transparent 62%, ${mix(70)} 82%, ${mix(92)} 100%)`,
  `radial-gradient(circle at 100% 100%, ${mix(60)} 0%, transparent 20%)`,
  `radial-gradient(ellipse 80% 70% at 50% 42%, ${mix(54)} 0%, ${mix(38)} 100%)`,
].join(',')

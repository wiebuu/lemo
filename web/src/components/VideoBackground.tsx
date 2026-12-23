import { useEffect, useRef, useState } from 'react'
import { Play } from 'lucide-react'
import type { EmbedAudio } from '../audio/embed'
import { studio } from '../state/studio'
import { backdropGrid, bgLight } from '../lib/backdropLight'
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
export function VideoBackground({ pictures, visible, phone, compact = false }: { pictures: { all: EmbedAudio[]; front: EmbedAudio }; visible: boolean; phone: boolean; /** the results are open below it */ compact?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [, redraw] = useState(0)
  const info = useStudio().track
  const track = info?.id
  const { all, front } = pictures

  // computer: how light the picture is, place by place, so the graph's lines can shade to it
  const video = front.videoId
  useEffect(() => {
    if (phone || !track?.startsWith('yt-')) return void studio.setBackdrop(null)
    let live = true
    void backdropGrid(video).then((grid) => live && studio.setBackdrop(grid ? { grid, bg: bgLight() } : null))
    return () => {
      live = false
    }
  }, [track, video, phone])

  // every player's picture fills the box (16:9, cut to cover it)
  useEffect(() => {
    const el = box.current!
    const fit = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      if (!w || !h) return
      const k = Math.max(w / 16, h / 9)
      el.querySelectorAll('iframe').forEach((f) => {
        f.style.position = 'absolute'
        f.style.pointerEvents = 'none'
        f.style.width = `${16 * k}px`
        f.style.height = `${9 * k}px`
        f.style.left = `${(w - 16 * k) / 2}px`
        f.style.top = `${(h - 9 * k) / 2}px`
        f.setAttribute('tabindex', '-1')
      })
    }
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    // a player swaps its element for an iframe a moment after it is made
    const mo = new MutationObserver(fit)
    mo.observe(el, { childList: true, subtree: true })
    fit()
    return () => {
      ro.disconnect()
      mo.disconnect()
    }
  }, [phone])

  // the one in front tells the computer's graph that a picture is behind it
  const frontOn = front.pictureOn
  useEffect(() => {
    studio.setVideoOn(frontOn && !phone)
    document.documentElement.toggleAttribute('data-video', frontOn && !phone) // (the graph's legend follows)
    return () => {
      studio.setVideoOn(false)
      document.documentElement.removeAttribute('data-video')
    }
  }, [frontOn, phone])

  const shows = (e: EmbedAudio) => (e.pictureOn || (phone && (!e.holdPicture || e.hasPlayed))) && visible
  // before the first play on the results: the song and its singer, then they give way to the picture
  const card = front.holdPicture && !front.hasPlayed && visible && !!info
  const title = info && (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-8 text-center"
      style={{
        opacity: card ? 1 : 0,
        transform: card ? 'none' : 'translateY(-8px) scale(1.04)',
        transition: 'opacity 700ms ease, transform 900ms cubic-bezier(.2,.7,.2,1)',
      }}
    >
      <div className="text-text font-semibold leading-tight text-[clamp(20px,5vw,34px)] max-w-[28ch]">{info.title}</div>
      {info.artist && <div className="text-sub text-[clamp(13px,3vw,18px)] tracking-wide">{info.artist}</div>}
      {/* (phones only: the whole card is the button) */}
      <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-sub-alt text-text text-[13px] font-medium pl-3 pr-3.5 h-9"><Play size={13} className="fill-current text-main" /> Tap to listen</div>
    </div>
  )
  const layers = all.map((e) => (
    <Layer key={e.videoId} embed={e} on={e === front && shows(e)} onChange={() => redraw((n) => n + 1)} />
  ))
  return (
    <div
      ref={box}
      aria-hidden={phone ? undefined : true}
      className={phone
        ? `pointer-events-none relative w-full shrink-0 ${visible ? `aspect-video opacity-100 max-h-[min(60vw,27dvh)] ${compact ? '[@media(max-height:700px)]:max-h-[18dvh]' : ''}` /* short phones: the graph and the scores need the room */ : 'max-h-0 opacity-0'}`
        : 'pointer-events-none fixed inset-0 -z-10 overflow-hidden'}
    >
      {phone ? (
        // a rounded picture with a faint glow of the theme colour
        <>
          <div className="absolute inset-0 rounded-2xl overflow-hidden transition-shadow duration-700"
            style={{ boxShadow: shows(front) ? '0 0 36px -6px color-mix(in srgb, var(--main) 22%, transparent)' : 'none' }}>
            {layers}
          </div>
          {title}
          {/* the player's own big play button is dead (it is under a page that drives it): a tap anywhere on the picture plays or pauses, like the round button below */}
          {visible && (
            <button
              type="button"
              aria-label="play / pause"
              onClick={() => void studio.togglePlay()}
              className="pointer-events-auto absolute inset-0 rounded-2xl bg-transparent [-webkit-tap-highlight-color:transparent]"
            />
          )}
        </>
      ) : (
        <>
          {layers}
          <div className="absolute inset-0 transition-opacity duration-700" style={{ opacity: shows(front) ? 1 : 0, background: SHADE_SCREEN }} />
        </>
      )}
    </div>
  )
}

/** One player's picture; the one not in front stays (playing, unheard) under a fade, ready to swap in. */
function Layer({ embed, on, onChange }: { embed: EmbedAudio; on: boolean; onChange: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const change = useRef(onChange)
  change.current = onChange
  useEffect(() => {
    embed.attach(host.current!)
    embed.onPicture = () => change.current()
    change.current()
    return () => {
      embed.onPicture = null
    }
  }, [embed])
  return <div ref={host} className="absolute inset-0 transition-opacity duration-500 ease-out" style={{ opacity: on ? 1 : 0 }} />
}

const BG = 'var(--bg)'
const mix = (pct: number) => `color-mix(in srgb, ${BG} ${pct}%, transparent)`
/** Computer: an even dim, a little deeper where the graph is, darker under the lyrics and player, and a light corner. */
const SHADE_SCREEN = [
  `linear-gradient(to bottom, ${mix(82)} 0%, transparent 14%, transparent 62%, ${mix(70)} 82%, ${mix(92)} 100%)`,
  `radial-gradient(circle at 100% 100%, ${mix(60)} 0%, transparent 20%)`,
  `radial-gradient(ellipse 80% 70% at 50% 42%, ${mix(54)} 0%, ${mix(38)} 100%)`,
].join(',')

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { apologyShown, hideApology } from '../state/apology'

/** The video's own background, so it has no edges on the panel it stands on. */
const STAGE = '#15191c'

const CHANGES = [
  'Songs now play from their own YouTube video, and you see it while you sing.',
  'The 10-second previews are short videos too.',
  'While you practise, the speed has four steps, and the singer’s voice can’t be turned down by itself.',
]

/** A note from Vishwas about the new look: sorry, why, and what changed. */
export function Apology({ onClose }: { onClose: () => void }) {
  const [never, setNever] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  // the picture under the video: the man standing, then the bow where the video can't play.
  // The video shows only once it is really moving, so a phone that won't play it never shows an empty box.
  const [moving, setMoving] = useState(false)
  const [bow, setBow] = useState(false)
  const close = () => {
    apologyShown()
    if (never) hideApology()
    onClose()
  }
  const closing = useRef(close)
  closing.current = close
  // a tap or key that was meant for what was on screen a moment ago (the guide, the tour) must not
  // close the note the instant it appears: it takes no dismissal in its first second and a half
  const opened = useRef(performance.now())
  const settled = () => performance.now() - opened.current > 1500

  useEffect(() => {
    // it counts as seen only once it has really been on screen for a few seconds: if the page
    // reloads or something covers it at once, it comes back next time
    const seen = setTimeout(apologyShown, 4000)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && settled()) {
        e.stopPropagation()
        closing.current()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      clearTimeout(seen)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [])

  // it plays once and stays on its last picture; where it may not play by itself (less motion
  // asked for, a phone saving battery) it rests on the bow
  useEffect(() => {
    const v = video.current!
    // the bow, where it can't play
    const rest = () => {
      setBow(true)
      setMoving(false)
      v.pause()
    }
    const onPlaying = () => setMoving(true)
    v.addEventListener('playing', onPlaying)
    v.muted = true
    let t: ReturnType<typeof setTimeout> | undefined
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) rest()
    else {
      v.play().catch(rest) // blocked (battery saver, data saver): rests on the bow
      // a phone can accept play() and still not move: after a moment, if it hasn't, rest on the bow
      t = setTimeout(() => v.currentTime < 0.15 && rest(), 4000)
    }
    v.addEventListener('error', rest)
    return () => {
      clearTimeout(t)
      v.removeEventListener('error', rest)
      v.removeEventListener('playing', onPlaying)
    }
  }, [])

  return createPortal(
    <div data-page-dialog className="overlay-in fixed inset-0 z-[90] bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-6"
      onMouseDown={(e) => e.target === e.currentTarget && settled() && close()}>
      <div role="dialog" aria-modal aria-labelledby="apology-title"
        className="sheet-in modal-card relative w-full sm:max-w-[25rem] rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[94dvh] overflow-y-auto overscroll-contain">
        <div className="relative h-40 sm:h-44 flex justify-center overflow-hidden" style={{ background: STAGE }}>
          <img src={bow ? '/apology-bow.jpg' : '/apology.jpg'} alt="a man kneels down and bows low to say sorry" width={640} height={480}
            className="absolute top-0 left-1/2 -translate-x-1/2 h-full w-[213px] sm:w-[235px] max-w-none object-cover" />
          <video ref={video} src="/apology.mp4" muted playsInline preload="auto" disablePictureInPicture aria-hidden
            className="absolute top-0 left-1/2 -translate-x-1/2 h-full w-[213px] sm:w-[235px] max-w-none object-cover pointer-events-none transition-opacity duration-300"
            style={{ opacity: moving && !bow ? 1 : 0 }} />
          {/* soft sides, drawn over the video (a CSS mask on a video shows nothing on some phones) */}
          <div aria-hidden className="absolute inset-0 pointer-events-none"
            style={{ background: `linear-gradient(90deg, ${STAGE} 0%, transparent 22%, transparent 78%, ${STAGE} 100%)` }} />
        </div>
        <button type="button" onClick={close} aria-label="close"
          className="absolute top-3 right-3 w-8 h-8 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10"><X size={16} /></button>

        <div className="px-5 sm:px-6 pt-4 sm:pt-5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-5">
          <h2 id="apology-title" className="text-[17px] sm:text-lg font-semibold tracking-tight text-text">I’m sorry for changing Lemody</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-text/75">
            Many of you loved how simple and quiet it looked, and so did I. We had to change it because of copyright: the songs belong to the people who made them.
          </p>
          <div className="mt-3 text-[12.5px] font-medium text-text">What’s different</div>
          <ul className="mt-1.5 space-y-1 text-[12.5px] leading-snug text-text/75">
            {CHANGES.map((c) => (
              <li key={c} className="flex gap-2"><span aria-hidden className="mt-[7px] w-1 h-1 shrink-0 rounded-full bg-main" />{c}</li>
            ))}
          </ul>
          <p className="mt-3 text-[13px] leading-relaxed text-text/75">
            The lyrics, the graph, your scores and hearing yourself back are all still here. A few smaller changes will come in the next days, but the biggest ones are done. Thank you for staying.
          </p>
          <div className="mt-3.5">
            <div className="text-[14px] font-semibold text-text leading-tight">Vishwas Singh</div>
            <div className="text-[11.5px] text-sub mt-0.5">Founder, Lemody</div>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 py-2 text-[12.5px] text-sub hover:text-text cursor-pointer select-none">
              <input type="checkbox" checked={never} onChange={(e) => setNever(e.target.checked)} className="w-4 h-4 accent-[var(--main)] shrink-0" />
              Don’t show again
            </label>
            <button type="button" onClick={close}
              className="h-10 px-5 rounded-full bg-text text-bg text-[13px] font-medium hover:opacity-90 active:scale-[.98] transition-all">Back to singing</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, Info, Pointer, X } from 'lucide-react'
import { signedIn, signInWithGoogle } from '../auth/firebase'
import { endTour, tourStep, useTour } from '../state/tour'
import { cx, useStudio } from './ui'

/*
 * A guided tour over the real app: each step lights up one thing on the screen, says what it
 * is and, where it's something to press, asks you to press it ("tap this song"). The first
 * steps are on the home screen and end by opening a song; the rest explain the song screen;
 * the last points at ⓘ, where all of this lives.
 */

interface Step {
  /** the screen it belongs on */
  on: 'home' | 'song'
  /** what to light up */
  target: string
  title: string
  body: string
  /** press the lit thing to go on (it's let through); else "next", and the thing can't be pressed */
  press?: boolean
  /** the hint under the text when it waits for a press */
  hint?: string
}

const STEPS: Step[] = [
  { on: 'home', target: '[data-tour="featured"]', title: 'Songs people know', body: 'The best-known songs in your language, in a new order each visit. Swipe sideways for more, or tap ▷ to watch 10 seconds.' },
  { on: 'home', target: 'button[aria-label="search songs, upload one or paste a YouTube link"]', title: 'Find any song', body: 'Search by title, artist or a line of the lyrics. You can also paste a YouTube link to add a song that isn’t here yet.' },
  { on: 'home', target: '[data-tour="featured"] button[aria-label^="sing "]', title: 'Open a song', body: 'Let’s try one. Tap this song to open it.', press: true, hint: 'Tap the song' },
  { on: 'song', target: '[aria-label^="pitch graph"]', title: 'The pitch graph', body: 'Time moves right to left past the line in the middle. The grey line is how the original singer sings; higher on the graph means a higher note.' },
  { on: 'song', target: 'button[aria-label^="play / pause"], button[aria-label^="loading"]', title: 'Listen first', body: 'Play the song: its video starts, and the melody moves across the graph. Press it again to pause.', press: true, hint: 'Tap play' },
  { on: 'song', target: 'button[aria-label="microphone"]', title: 'Turn on your mic', body: 'Sing and your voice draws a coloured line on the graph, right on top of the singer’s. Your browser asks for permission once. Earphones work best.', press: true, hint: 'Tap the mic' },
  { on: 'song', target: 'button[aria-label="start test"]', title: 'Get a score', body: 'When you’re ready, press Sing and sing along. Press Finish whenever you like: you get a score for pitch, key, rhythm and more. 10 seconds or more can land you on the leaderboard.' },
  { on: 'song', target: '[data-tour="settings-bar"]', title: 'Practice tools', body: 'Slow the song down, pick a difficulty, change the lyrics’ script and size, and choose the colours of the lines.' },
  { on: 'song', target: '[data-tour="lyrics"]', title: 'Lyrics', body: 'The lyrics follow the song word by word. Pinch to make them bigger or smaller.' },
  { on: 'song', target: '[data-tour="help"]', title: 'Help is always here', body: 'Come here anytime for “How Lemody works”: see how anything works, or take this tour again.' },
]
export const SONG_STEP = STEPS.findIndex((s) => s.on === 'song')

const PAD = 6

export function Tour() {
  const step = useTour()
  const s = useStudio()
  const [rect, setRect] = useState<DOMRect | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const [cardH, setCardH] = useState(180)
  useLayoutEffect(() => {
    if (card.current) setCardH(card.current.offsetHeight)
  })
  const cur = step === null ? null : STEPS[step]
  const onSong = !!s.track && !s.busy

  // the song opened: on to the song steps (and back to the home steps if it was closed)
  useEffect(() => {
    if (cur?.on === 'home' && s.track) tourStep(SONG_STEP)
  }, [s.track]) // eslint-disable-line react-hooks/exhaustive-deps

  // follow the lit thing as the page moves (it may not exist yet: a song still opening)
  useLayoutEffect(() => {
    if (!cur) return
    let el: Element | null = null
    let raf = 0
    const find = () => {
      const want = cur.on === 'song' ? onSong : !s.track
      el = want ? document.querySelector(cur.target) : null
      const r = el?.getBoundingClientRect() ?? null
      setRect((was) => (r && r.width > 0 && r.height > 0 ? (was && Math.abs(was.x - r.x) + Math.abs(was.y - r.y) + Math.abs(was.width - r.width) + Math.abs(was.height - r.height) < 1 ? was : r) : null))
      raf = requestAnimationFrame(find)
    }
    find()
    if (!cur.press) document.querySelector(cur.target)?.scrollIntoView({ block: 'nearest' })
    return () => cancelAnimationFrame(raf)
  }, [cur, onSong, s.track])

  // pressing the lit thing (a press step) moves on
  useEffect(() => {
    if (!cur?.press || step === null) return
    const onClick = (e: MouseEvent) => {
      const el = document.querySelector(cur.target)
      if (el && el.contains(e.target as Node) && cur.on === 'song') setTimeout(() => tourStep(step + 1), 250)
    }
    window.addEventListener('click', onClick, true)
    return () => window.removeEventListener('click', onClick, true)
  }, [cur, step])

  useEffect(() => {
    if (step === null) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && endTour()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step])

  if (step === null || !cur) return null
  const last = step === STEPS.length - 1
  const vw = window.innerWidth, vh = window.innerHeight
  const hole = rect && { x: rect.left - PAD, y: rect.top - PAD, w: rect.width + PAD * 2, h: rect.height + PAD * 2 }
  // the card: under the lit thing if there's room, else above it; a big thing (the graph on a
  // phone) gets the card over its bottom edge; nothing lit yet: in the middle
  const cardW = Math.min(340, vw - 24)
  const gap = 12
  const top = !hole ? (vh - cardH) / 2
    : hole.y + hole.h + gap + cardH <= vh - gap ? hole.y + hole.h + gap
    : hole.y - gap - cardH >= gap ? hole.y - gap - cardH
    : vh - cardH - Math.max(gap, 16)
  const left = hole ? Math.min(Math.max(12, hole.x + hole.w / 2 - cardW / 2), vw - cardW - 12) : (vw - cardW) / 2
  // clicks outside the lit thing go nowhere; on a press step the lit thing itself works
  const block = (x: number, y: number, w: number, h: number, k: string) =>
    w > 0 && h > 0 ? <div key={k} className="fixed" style={{ left: x, top: y, width: w, height: h }} onClick={(e) => e.stopPropagation()} /> : null

  return createPortal(
    <div className="fixed inset-0 z-[95]" style={{ pointerEvents: 'none' }} aria-live="polite">
      <div style={{ pointerEvents: 'auto' }}>
        {hole ? (
          <>
            {block(0, 0, vw, hole.y, 't')}
            {block(0, hole.y + hole.h, vw, vh - hole.y - hole.h, 'b')}
            {block(0, hole.y, hole.x, hole.h, 'l')}
            {block(hole.x + hole.w, hole.y, vw - hole.x - hole.w, hole.h, 'r')}
            {!cur.press && block(hole.x, hole.y, hole.w, hole.h, 'c')}
          </>
        ) : block(0, 0, vw, vh, 'all')}
      </div>
      {hole && cur.press && (
        <div className="fixed pointer-events-none" style={{ left: hole.x + hole.w / 2, top: hole.y + hole.h / 2 }} aria-hidden>
          <span className="tour-ripple absolute -left-5 -top-5 w-10 h-10 rounded-full border-2 border-main" />
          <span className="tour-hand absolute left-0 top-1 text-text drop-shadow-[0_2px_6px_rgba(0,0,0,.6)]">
            <Pointer size={30} strokeWidth={1.8} className="fill-bg" />
          </span>
        </div>
      )}
      {hole ? (
        <div className="tour-hole fixed rounded-xl" style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h }} />
      ) : (
        <div className="fixed inset-0 bg-black/60 transition-opacity" />
      )}
      <div ref={card} role="dialog" aria-label={cur.title} key={step}
        className="tour-card fixed modal-card rounded-2xl shadow-2xl p-4" style={{ left, top, width: cardW, pointerEvents: 'auto' }}>
        <div className="flex items-center justify-between">
          <span className="text-[10.5px] uppercase tracking-wider text-main">{step + 1} of {STEPS.length}</span>
          <button type="button" onClick={endTour} aria-label="end the tour" className="-mr-1.5 -mt-1 p-1.5 rounded-full text-sub hover:text-text"><X size={14} /></button>
        </div>
        <div className="mt-1 text-[15px] font-semibold text-text flex items-center gap-1.5">
          {last && <Info size={15} className="text-main" />}{cur.title}
        </div>
        <p className="mt-1 text-[12.5px] text-sub leading-relaxed">{!hole && cur.on === 'song' ? 'Opening the song…' : cur.body}</p>
        <div className="mt-3 flex items-center gap-2">
          <button type="button" onClick={endTour} className="text-[12px] text-sub hover:text-text">{last ? '' : 'Skip tour'}</button>
          <span className="flex-1" />
          {cur.press && !last ? (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-main/15 text-main text-[12px] font-medium pl-2 pr-2.5 h-8">
                <Pointer size={14} className="tour-tap" /> {cur.hint}
              </span>
              {cur.on === 'song' && (
                <button type="button" onClick={() => tourStep(step + 1)} className="text-[12px] text-sub hover:text-text underline-offset-2 hover:underline">Skip</button>
              )}
            </>
          ) : last ? (
            <>
              {!signedIn() && (
                <button type="button" onClick={() => void signInWithGoogle().then(() => signedIn() && endTour())}
                  className="h-8 rounded-full bg-sub-alt text-text text-[12px] px-3">Sign in</button>
              )}
              <button type="button" onClick={endTour} className="h-8 rounded-full bg-main text-bg text-[12px] font-medium px-4">Done</button>
            </>
          ) : (
            <button type="button" onClick={() => tourStep(step + 1)} disabled={!hole}
              className={cx('h-8 rounded-full bg-main text-bg text-[12px] font-medium px-4 inline-flex items-center gap-1', !hole && 'opacity-50')}>
              Next <ArrowRight size={13} />
            </button>
          )}
        </div>
        {last && !signedIn() && <p className="mt-2 text-[11px] text-sub">Sign in (free) to keep your results, streak and leaderboard places.</p>}
      </div>
    </div>,
    document.body,
  )
}

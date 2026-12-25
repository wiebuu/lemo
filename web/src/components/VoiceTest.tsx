// The voice test, the same everywhere (songs for your voice, the singing course, your profile):
// hum an easy note, then the screen plays notes one at a time and you sing each one back —
// a step lower each time until you can't, then a step higher. About a minute.

import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Mic, Volume2 } from 'lucide-react'
import { median, midiToNoteName } from '../lib/music'
import { rangeFrom, type VoiceRange } from '../lib/voice'
import { VoiceIO } from '../practice/trainer'
import { cx } from './ui'
import { VoiceMap } from './VoiceMap'

type Stage = 'intro' | 'easy' | 'down' | 'up'
const STEP = 2 // semitones between notes
const HOLD = 0.8 // seconds in tune to count a note as sung
const WAIT = 7 // seconds to find a note before the test moves on
const [FLOOR, ROOF] = [33, 86]

/** A copy of what the mic hears, redrawn at screen rate while listening. */
function useFrames(on: boolean) {
  const [, set] = useState(0)
  useEffect(() => {
    if (!on) return
    let raf = 0
    const loop = () => {
      set((n) => n + 1)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [on])
}

export function VoiceTest({ onDone, io, wide }: { onDone: (v: VoiceRange) => void; /** the course passes its own mic and speaker */ io?: VoiceIO; /** on its own page: larger, with the voice types beside the start */ wide?: boolean }) {
  const own = useRef<VoiceIO | null>(null)
  const voice = io ?? (own.current ??= new VoiceIO())
  useEffect(() => () => own.current?.close(), [])

  const [stage, setStage] = useState<Stage>('intro')
  const [mic, setMic] = useState<'off' | 'starting' | 'on' | string>('off')
  const [target, setTarget] = useState(0)
  const st = useRef({ midi: null as number | null, heard: [] as number[], held: 0, since: 0, easy: 0, matched: [] as number[] })
  const trail = useRef<{ t: number; m: number | null }[]>([])
  useFrames(stage !== 'intro' && mic === 'on')

  const finish = useCallback(() => {
    const s = st.current
    voice.onReading = null
    if (!io) voice.stop() // the course keeps its mic on for the lessons
    onDone(rangeFrom(s.easy, s.matched))
  }, [voice, io, onDone])

  /** play the next note to sing back (or end that direction / the test) */
  const ask = useCallback((dir: 'down' | 'up', note: number) => {
    const s = st.current
    if (note < FLOOR || note > ROOF) {
      if (dir === 'down') return ask('up', s.easy + STEP)
      return finish()
    }
    s.held = 0
    s.heard = []
    s.since = performance.now() / 1000 + 1.1
    setStage(dir)
    setTarget(note)
    voice.play(note, 1)
  }, [voice, finish])

  const giveUp = useCallback(() => {
    const s = st.current
    if (stage === 'down') ask('up', s.easy + STEP)
    else finish()
  }, [stage, ask, finish])

  const start = async () => {
    setMic('starting')
    try {
      await voice.start()
      setMic('on')
      st.current = { midi: null, heard: [], held: 0, since: performance.now() / 1000, easy: 0, matched: [] }
      setStage('easy')
    } catch (e) {
      setMic((e as Error).message)
    }
  }

  useEffect(() => {
    if (stage === 'intro') return
    let last = 0
    voice.onReading = (r, quiet) => {
      const s = st.current
      const now = performance.now() / 1000
      const dt = last ? Math.min(0.1, now - last) : 0
      last = now
      if (quiet) return
      s.midi = r.midi
      trail.current.push({ t: now, m: r.midi })
      if (trail.current.length > 600) trail.current.splice(0, 200)
      if (stage === 'easy') {
        if (r.midi === null) return void (s.held = Math.max(0, s.held - dt))
        const mid = s.heard.length ? median(s.heard.slice(-40)) : r.midi
        if (Math.abs(r.midi - mid) > 1) return void ((s.heard = [r.midi]), (s.held = 0))
        s.heard.push(r.midi)
        s.held += dt
        if (s.held >= 2) {
          s.easy = Math.round(median(s.heard))
          ask('down', s.easy - STEP)
        }
        return
      }
      // singing back the note played: within a semitone of it, held a moment
      if (r.midi !== null && Math.abs(r.midi - target) <= 1) s.held += dt
      if (s.held >= HOLD) {
        s.matched.push(target)
        return ask(stage, stage === 'down' ? target - STEP : target + STEP)
      }
      if (now - s.since > WAIT) giveUp()
    }
    return () => {
      voice.onReading = null
    }
  }, [voice, stage, target, ask, giveUp])

  const s = st.current
  if (stage === 'intro') {
    const intro = (
      <div className={cx(!wide && 'text-center max-w-sm mx-auto')}>
        <h1 className={cx('font-semibold tracking-[-0.035em] leading-[1.08] text-text', wide ? 'text-[29px] sm:text-[42px]' : 'text-[25px] sm:text-[30px]')}>Find your voice</h1>
        <p className={cx('mt-3 text-[15px] sm:text-[16px] text-sub leading-relaxed', wide && 'max-w-md')}>
          Sing back a few notes to get your voice type, your range and the songs that suit you. It takes about a minute.
        </p>
        <button type="button" onClick={() => void start()} disabled={mic === 'starting'}
          className={cx('mt-6 h-12 px-7 rounded-full bg-main text-bg text-[15px] font-semibold hover:opacity-90 active:scale-[.98] transition-all disabled:opacity-60 inline-flex items-center justify-center gap-2', wide && 'w-full sm:w-auto')}>
          <Mic size={17} /> {mic === 'starting' ? 'Starting the mic…' : 'Start the test'}
        </button>
        {mic !== 'off' && mic !== 'starting' && <p className="mt-3 text-[13px] text-error">{mic}</p>}
      </div>
    )
    if (!wide) return intro
    return (
      <div className="lg:min-h-[56vh] grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] items-center gap-8 lg:gap-14">
        {intro}
        <div className="rounded-2xl bg-sub-alt/50 p-4 sm:p-6"><VoiceMap /></div>
      </div>
    )
  }

  const easy = stage === 'easy'
  const near = !easy && s.midi !== null && Math.abs(s.midi - target) <= 1
  const progress = Math.min(1, s.held / (easy ? 2 : HOLD))
  return (
    <div className={cx('text-center mx-auto', wide ? 'max-w-2xl' : 'max-w-sm')}>
      <div className="mx-auto max-w-[220px] flex gap-1.5" role="img" aria-label={`Step ${easy ? 1 : stage === 'down' ? 2 : 3} of 3`}>
        {[0, 1, 2].map((i) => <span key={i} className={cx('flex-1 h-1 rounded-full transition-colors', i <= (easy ? 0 : stage === 'down' ? 1 : 2) ? 'bg-main' : 'bg-line')} />)}
      </div>
      <h2 className="mt-5 text-[22px] sm:text-[28px] font-semibold tracking-tight text-text">
        {easy ? 'Hum an easy “aah”' : stage === 'down' ? 'Sing it back, going lower' : 'Sing it back, going higher'}
      </h2>
      <p className="mt-1 text-[14px] text-sub">
        {easy ? 'Any comfortable note. Hold it for two seconds.' : 'Bring your line onto the band and hold it. Don’t strain.'}
      </p>
      <div className="mt-5 flex items-end justify-center gap-3">
        {easy ? (
          <span className="text-[28px] leading-none font-semibold text-text font-mono">{s.midi !== null ? midiToNoteName(s.midi) : '—'}</span>
        ) : (
          <>
            <span className="text-[30px] leading-none font-semibold text-text font-mono">{midiToNoteName(target)}</span>
            <span className={cx('text-[13px] pb-0.5', near ? 'text-main' : 'text-sub')}>
              {s.midi === null ? 'Listening' : near ? 'Hold it' : s.midi < target ? 'Go higher' : 'Go lower'}
            </span>
          </>
        )}
      </div>
      <PitchLine trail={trail} target={easy ? null : target} tall={wide} />
      <div className="mt-3 mx-auto max-w-[220px] h-[4px] rounded-full bg-line overflow-hidden">
        <div className="h-full bg-main rounded-full" style={{ width: `${progress * 100}%`, transition: 'width 80ms linear' }} />
      </div>
      {!easy && (
        <>
          <div className="mt-5 flex items-center justify-center gap-2">
            <button type="button" onClick={() => { st.current.since = performance.now() / 1000 + 1.1; voice.play(target, 1) }}
              className="h-10 px-4 rounded-full bg-sub-alt text-[13px] font-medium text-text hover:bg-line transition-colors inline-flex items-center gap-1.5">
              <Volume2 size={13} /> Hear it again
            </button>
            <button type="button" onClick={giveUp}
              className="h-10 px-4 rounded-full bg-sub-alt text-[13px] font-medium text-text hover:bg-line transition-colors inline-flex items-center gap-1.5">
              {stage === 'down' ? <ArrowDown size={13} /> : <ArrowUp size={13} />} Can’t reach it
            </button>
          </div>
        </>
      )}
    </div>
  )
}

const SPAN = 6 // seconds of singing shown
const ROWS = 8 // semitones above and below the middle

/**
 * What you sing as a moving line, like a test's graph: the note to match is a band across it,
 * your voice a line coming in from the right. Above the band: too high; below: too low.
 */
function PitchLine({ trail, target, tall }: { tall?: boolean; trail: { current: { t: number; m: number | null }[] }; target: number | null }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const ctx = cv.getContext('2d')!
    const css = getComputedStyle(document.documentElement)
    const colour = (n: string, d: string) => css.getPropertyValue(n).trim() || d
    const [main, sub, line] = [colour('--main', '#5fd4c4'), colour('--sub', '#888'), colour('--line', '#333')]
    let centre = target ?? 55
    let raf = 0
    const draw = () => {
      const dpr = window.devicePixelRatio || 1
      const W = cv.clientWidth
      const H = cv.clientHeight
      if (cv.width !== Math.round(W * dpr)) [cv.width, cv.height] = [Math.round(W * dpr), Math.round(H * dpr)]
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      const now = performance.now() / 1000
      const pts = trail.current.filter((p) => p.t > now - SPAN)
      // the middle follows the note to match (or, humming, your voice), smoothly
      const sung = pts.filter((p) => p.m !== null).slice(-20).map((p) => p.m as number)
      const want = target ?? (sung.length ? sung.reduce((a, b) => a + b, 0) / sung.length : centre)
      centre += (want - centre) * 0.08
      const y = (m: number) => H / 2 - ((m - centre) / ROWS) * (H / 2)
      const x = (t: number) => W - 14 - ((now - t) / SPAN) * (W - 14)
      // a faint row per note, with the C's named
      ctx.font = '10px ui-monospace, monospace'
      for (let m = Math.floor(centre - ROWS); m <= Math.ceil(centre + ROWS); m++) {
        ctx.fillStyle = line
        ctx.globalAlpha = m % 12 === 0 ? 0.9 : 0.35
        ctx.fillRect(0, Math.round(y(m)), W, 1)
        if (m % 12 === 0) {
          ctx.globalAlpha = 0.8
          ctx.fillStyle = sub
          ctx.fillText(midiToNoteName(m), 4, y(m) - 3)
        }
      }
      ctx.globalAlpha = 1
      if (target !== null) {
        // the band: the note, a semitone either side counts
        ctx.fillStyle = main
        ctx.globalAlpha = 0.14
        ctx.fillRect(0, y(target + 1), W, y(target - 1) - y(target + 1))
        ctx.globalAlpha = 0.9
        ctx.fillRect(0, y(target) - 1, W, 2)
        ctx.globalAlpha = 1
      }
      // your voice
      ctx.lineWidth = 2.5
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      let last: { t: number; m: number | null } | null = null
      for (const p of pts) {
        if (p.m !== null && last?.m != null && p.t - last.t < 0.15) {
          const on = target === null || Math.abs(p.m - target) <= 1
          ctx.strokeStyle = on ? main : sub
          ctx.beginPath()
          ctx.moveTo(x(last.t), y(last.m))
          ctx.lineTo(x(p.t), y(p.m))
          ctx.stroke()
        }
        last = p
      }
      const tip = pts.at(-1)
      if (tip?.m != null && now - tip.t < 0.2) {
        ctx.fillStyle = target === null || Math.abs(tip.m - target) <= 1 ? main : sub
        ctx.beginPath()
        ctx.arc(x(tip.t), y(tip.m), 4.5, 0, Math.PI * 2)
        ctx.fill()
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [trail, target])
  return <canvas ref={ref} className={cx('mt-4 w-full rounded-2xl bg-sub-alt/50', tall ? 'h-[210px] sm:h-[280px]' : 'h-[170px] sm:h-[200px]')} aria-hidden />
}

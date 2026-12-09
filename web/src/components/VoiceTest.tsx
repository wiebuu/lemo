// The voice test, the same everywhere (songs for your voice, the singing course, your profile):
// hum an easy note, then the screen plays notes one at a time and you sing each one back —
// a step lower each time until you can't, then a step higher. About a minute.

import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Mic, Volume2 } from 'lucide-react'
import { median, midiToNoteName } from '../lib/music'
import { rangeFrom, type VoiceRange } from '../lib/voice'
import { VoiceIO } from '../practice/trainer'
import { cx } from './ui'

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

export function VoiceTest({ onDone, io }: { onDone: (v: VoiceRange) => void; /** the course passes its own mic and speaker */ io?: VoiceIO }) {
  const own = useRef<VoiceIO | null>(null)
  const voice = io ?? (own.current ??= new VoiceIO())
  useEffect(() => () => own.current?.close(), [])

  const [stage, setStage] = useState<Stage>('intro')
  const [mic, setMic] = useState<'off' | 'starting' | 'on' | string>('off')
  const [target, setTarget] = useState(0)
  const st = useRef({ midi: null as number | null, heard: [] as number[], held: 0, since: 0, easy: 0, matched: [] as number[] })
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
  const steps = s.matched.length
  if (stage === 'intro') {
    return (
      <div className="text-center max-w-sm mx-auto">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-main/10 text-main flex items-center justify-center"><Mic size={22} /></div>
        <h2 className="mt-4 text-[22px] sm:text-2xl font-semibold tracking-tight text-text">Find your voice</h2>
        <p className="mt-2 text-[13px] sm:text-sm text-sub leading-relaxed">
          Hum an easy note, then sing back each note you hear: a step lower each time, then a step higher. About a minute.
          Somewhere quiet, with your headphones off, works best.
        </p>
        <button type="button" onClick={() => void start()} disabled={mic === 'starting'}
          className="mt-6 h-11 px-6 rounded-full bg-main text-bg text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-60">
          {mic === 'starting' ? 'Starting the mic…' : 'Start the test'}
        </button>
        {mic !== 'off' && mic !== 'starting' && <p className="mt-3 text-[12px] text-error">{mic}</p>}
      </div>
    )
  }

  const easy = stage === 'easy'
  const near = !easy && s.midi !== null && Math.abs(s.midi - target) <= 1
  const progress = Math.min(1, s.held / (easy ? 2 : HOLD))
  const R = 58
  const C = 2 * Math.PI * R
  return (
    <div className="text-center max-w-sm mx-auto">
      <p className="text-[11px] uppercase tracking-[0.14em] text-sub">
        {easy ? 'Step 1 of 3' : stage === 'down' ? 'Step 2 of 3 · going lower' : 'Step 3 of 3 · going higher'}
      </p>
      <h2 className="mt-1.5 text-[20px] sm:text-2xl font-semibold tracking-tight text-text">
        {easy ? 'Hum an easy “aah”' : 'Sing this note back'}
      </h2>
      <p className="mt-1 text-[13px] text-sub">
        {easy ? 'The note you’d hum without thinking. Hold it for two seconds.' : 'Match it and hold it. If it’s out of reach, that’s your edge: tap below.'}
      </p>
      <div className="mt-6 flex justify-center">
        <div className="relative w-[148px] h-[148px]">
          <svg viewBox="0 0 148 148" className="absolute inset-0 -rotate-90">
            <circle cx="74" cy="74" r={R} fill="none" stroke="var(--line)" strokeWidth="5" />
            <circle cx="74" cy="74" r={R} fill="none" stroke="var(--main)" strokeWidth="5" strokeLinecap="round"
              strokeDasharray={C} strokeDashoffset={C * (1 - progress)} style={{ transition: 'stroke-dashoffset 80ms linear' }} />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            {easy ? (
              <span className="text-2xl font-semibold text-text font-mono">{s.midi !== null ? midiToNoteName(s.midi) : '—'}</span>
            ) : (
              <>
                <span className="text-[30px] leading-none font-semibold text-text font-mono">{midiToNoteName(target)}</span>
                <span className={cx('mt-1.5 text-[12px] font-mono', near ? 'text-main' : 'text-sub')}>
                  {s.midi === null ? 'listening' : `you: ${midiToNoteName(s.midi)}`}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
      {!easy && (
        <>
          <div className="mt-5 flex items-center justify-center gap-2">
            <button type="button" onClick={() => { st.current.since = performance.now() / 1000 + 1.1; voice.play(target, 1) }}
              className="h-9 px-4 rounded-full border border-line text-[13px] text-sub hover:text-text inline-flex items-center gap-1.5">
              <Volume2 size={13} /> Hear it again
            </button>
            <button type="button" onClick={giveUp}
              className="h-9 px-4 rounded-full border border-line text-[13px] text-sub hover:text-text inline-flex items-center gap-1.5">
              {stage === 'down' ? <ArrowDown size={13} /> : <ArrowUp size={13} />} Can’t reach it
            </button>
          </div>
          <p className="mt-4 text-[12px] text-sub tabular-nums">{steps} {steps === 1 ? 'note' : 'notes'} sung back so far</p>
        </>
      )}
    </div>
  )
}

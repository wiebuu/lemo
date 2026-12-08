// The note run on screen: a level strip and a look at the level; then the lane, where blocks
// slide in from the right, your voice draws a line at the marker and a block fills while
// you're on it; then your score. Drawn in the theme's colours.

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, Check, ChevronLeft, Flame, Gauge, Lock, Music2, Play, RotateCcw, Star, Target, Volume2, X } from 'lucide-react'
import { cx } from '../components/ui'
import { label, stepsFor } from './course'
import { GameRun, PASS, buildLevel, gameStars, openLevel, type GameLevel } from './game'
import { addPractice, type Progress } from './progress'
import type { VoiceIO } from './trainer'

const LEAD = 3 // seconds of count-in before the first block reaches the marker
const GOOD = 0.6 // a block this full counts as got

type Phase = 'ready' | 'run' | 'done'
interface Hud { score: number; count: number; i: number; streak: number; say: '' | 'on' | 'higher' | 'lower' | 'sing' }
interface Result { score: number; got: number; fills: number[]; best: number; record: boolean; streak: number }

export default function NoteRun({ voice, p, update, back }: { voice: VoiceIO; p: Progress; update: (x: Partial<Progress>) => void; back: () => void }) {
  const open = openLevel(p.game?.best)
  const [level, setLevel] = useState(open)
  const [phase, setPhase] = useState<Phase>('ready')
  const [error, setError] = useState<string | null>(null)
  const [hud, setHud] = useState<Hud>({ score: 0, count: 0, i: 0, streak: 0, say: '' })
  const [result, setResult] = useState<Result | null>(null)
  const run = useRef<GameRun | null>(null)
  const startAt = useRef(0)
  const longest = useRef(0)
  const bar = useRef<HTMLDivElement>(null)
  const built = buildLevel(level)
  const best = p.game?.best?.[level] ?? 0

  const start = useCallback(async (lv: number) => {
    setError(null)
    try {
      await voice.start()
    } catch (e) {
      setError((e as Error).message)
      setPhase('ready')
      return
    }
    run.current = new GameRun(buildLevel(lv))
    startAt.current = performance.now() / 1000 + LEAD
    longest.current = 0
    setLevel(lv)
    setHud({ score: 0, count: LEAD, i: 0, streak: 0, say: '' })
    setResult(null)
    setPhase('run')
    voice.play(p.home) // your home note, to start from
  }, [voice, p.home])

  const finish = useCallback(() => {
    const r = run.current
    if (!r) return
    run.current = null
    const s = r.score
    const was = p.game?.best?.[r.level.level] ?? 0
    update({
      game: { best: { ...p.game?.best, [r.level.level]: Math.max(was, s) }, plays: (p.game?.plays ?? 0) + 1 },
      log: addPractice(p.log, r.level.length, r.got),
    })
    setResult({ score: s, got: r.got, fills: r.level.notes.map((_, i) => r.fill(i)), best: Math.max(was, s), record: s > was && was > 0, streak: longest.current })
    setPhase('done')
    voice.stop()
  }, [p, update, voice])

  const stop = () => {
    run.current = null
    voice.stop()
    setPhase('ready')
  }

  useEffect(() => {
    voice.onReading = (r, quiet) => {
      if (quiet || !run.current) return
      run.current.push(r, p.home, performance.now() / 1000 - startAt.current)
    }
    return () => {
      voice.onReading = null
    }
  }, [voice, p.home])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      if (e.target instanceof HTMLButtonElement) return
      e.preventDefault()
      if (phase === 'ready') void start(level)
      else if (phase === 'done' && result) void start(result.score >= PASS ? level + 1 : level)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, level, result, start])

  const onHud = useCallback((h: Hud) => {
    longest.current = Math.max(longest.current, h.streak)
    setHud(h)
  }, [])

  // the first few notes of the level, so you know what's coming
  const hear = () => voice.playLine(built.notes.slice(0, 8).map((n) => p.home + n.semi), 0.5)
  const name = (s: number) => label(s, p.notation, p.home).text

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={phase === 'run' ? stop : back} className="-ml-1 inline-flex items-center gap-0.5 h-7 pr-2 text-[12px] text-sub hover:text-text transition-colors">
          {phase === 'run' ? <><X size={14} /> Stop</> : <><ChevronLeft size={15} /> Course</>}
        </button>
        <span className="text-[11px] text-sub tabular-nums">Note run · level {level}</span>
      </div>

      {phase === 'ready' && (
        <div className="screen-in mt-3 max-w-xl mx-auto">
          <LevelStrip level={level} open={open} best={p.game?.best} pick={setLevel} />

          <div className="mt-3 rounded-2xl border border-line overflow-hidden">
            <div className="flex items-start justify-between gap-3 px-4 pt-3.5">
              <div className="min-w-0">
                <div className="text-[10.5px] font-medium uppercase tracking-[0.16em] text-main">Level {level}</div>
                <div className="mt-0.5 text-[15px] font-semibold tracking-tight text-text">{built.about}</div>
              </div>
              <div className="text-right shrink-0">
                <Stars n={gameStars(best)} size={14} />
                <div className="mt-1 text-[11px] text-sub tabular-nums">{best ? `best ${best}%` : 'not played yet'}</div>
              </div>
            </div>
            <Roll level={built} name={name} />
            <div className="grid grid-cols-3 divide-x divide-line border-t border-line">
              <Fact icon={<Music2 size={13} />} value={String(built.notes.length)} text="notes" />
              <Fact icon={<Gauge size={13} />} value={`${Math.round(built.length)} s`} text="long" />
              <Fact icon={<Target size={13} />} value={built.tol >= 48 ? 'easy' : built.tol >= 38 ? 'medium' : 'strict'} text="tuning" />
            </div>
          </div>

          {error && <p className="mt-3 text-[13px] text-error text-center">{error}</p>}
          <div className="mt-4 grid grid-cols-[auto_1fr] gap-2">
            <button type="button" onClick={hear} className="inline-flex items-center justify-center gap-1.5 h-12 rounded-full px-5 text-[13px] font-medium bg-sub-alt text-text active:scale-[.98] transition-all"><Volume2 size={15} /> Hear it</button>
            <button type="button" onClick={() => void start(level)} className="inline-flex items-center justify-center gap-2 h-12 rounded-full text-[14px] font-semibold bg-main text-bg hover:opacity-90 active:scale-[.98] transition-all"><Play size={15} className="fill-current" /> Play level {level}</button>
          </div>

          <ol className="mt-5 grid grid-cols-3 gap-2 text-center">
            {['Notes slide in from the right', 'Sing each as it crosses the line', `${PASS}% opens the next level`].map((t, i) => (
              <li key={t} className="rounded-xl bg-sub-alt/60 px-2 py-2.5">
                <span className="block text-[13px] font-semibold text-main tabular-nums">{i + 1}</span>
                <span className="block mt-0.5 text-[10.5px] leading-snug text-sub">{t}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {phase === 'run' && run.current && (
        <div className="mt-2">
          <div className="flex items-end justify-between gap-3">
            <div className="text-[30px] leading-none font-semibold tracking-tight text-text tabular-nums">{hud.score}<span className="text-sm text-sub">%</span></div>
            <div className="flex items-center gap-1.5 text-[12px] tabular-nums">
              {hud.streak > 1 && <span key={hud.streak} className="screen-in inline-flex items-center gap-1 rounded-full bg-main/12 text-main font-medium px-2 py-1"><Flame size={12} /> {hud.streak} in a row</span>}
              <span className="rounded-full bg-sub-alt text-sub px-2 py-1">{Math.min(hud.i + 1, built.notes.length)}/{built.notes.length}</span>
            </div>
          </div>
          <div className="mt-2 h-[3px] rounded-full bg-line overflow-hidden"><div ref={bar} className="h-full bg-main rounded-full" style={{ width: 0 }} /></div>

          <div className="mt-2 relative rounded-2xl border border-line bg-sub-alt/30 overflow-hidden">
            <Lane run={run} startAt={startAt} bar={bar} p={p} level={built} onHud={onHud} onEnd={finish} />
            {hud.count > 0 && (
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span key={hud.count} className="screen-in text-6xl font-semibold text-text tabular-nums">{hud.count}</span>
                <span className="mt-1 text-[12px] text-sub">first note: <b className="text-text font-medium">{name(built.notes[0].semi)}</b></span>
              </div>
            )}
          </div>

          {/* what to sing now, what comes next, and how you're doing */}
          <div className="mt-2 grid grid-cols-[1fr_1.5fr_1fr] items-stretch gap-2 text-center">
            <Cell title="now" value={built.notes[hud.i] ? name(built.notes[hud.i].semi) : '—'} strong />
            <div className={cx('rounded-xl flex items-center justify-center gap-1.5 text-[13px] font-medium transition-colors',
              hud.say === 'on' ? 'bg-main/15 text-main' : 'bg-sub-alt/60 text-text')}>
              {hud.say === 'on' ? <><Check size={15} /> On it</> : hud.say === 'higher' ? <><ArrowUp size={15} /> Higher</> : hud.say === 'lower' ? <><ArrowDown size={15} /> Lower</> : <span className="text-sub">{hud.say === 'sing' ? 'Sing' : 'Get ready'}</span>}
            </div>
            <Cell title="next" value={built.notes[hud.i + 1] ? name(built.notes[hud.i + 1].semi) : '—'} />
          </div>
        </div>
      )}

      {phase === 'done' && result && (
        <div className="screen-in mt-5 max-w-sm mx-auto text-center">
          <div className="text-[10.5px] font-medium uppercase tracking-[0.16em] text-main">
            {result.score >= PASS ? `Level ${level} passed` : `Level ${level}`}{result.record ? ' · new best' : ''}
          </div>
          <div className="mt-3 relative mx-auto w-40 h-40">
            <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90" aria-hidden>
              <circle cx="60" cy="60" r="54" fill="none" stroke="var(--line)" strokeWidth="6" />
              <circle cx="60" cy="60" r="54" fill="none" stroke="var(--main)" strokeWidth="6" strokeLinecap="round" strokeDasharray={339.3} strokeDashoffset={339.3 * (1 - result.score / 100)} />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <div className="text-[40px] leading-none font-semibold tracking-tight text-text tabular-nums">{result.score}<span className="text-base text-sub">%</span></div>
              <div className="mt-2"><Stars n={gameStars(result.score)} size={16} /></div>
            </div>
          </div>
          <p className="mt-3 text-[13px] text-sub">{result.score >= 90 ? 'Brilliant.' : result.score >= 75 ? 'Nicely sung.' : result.score >= PASS ? 'Through. Go again for more stars.' : `${PASS}% opens level ${level + 1}. Hear it once, then try again.`}</p>

          {/* every note of the round: how full you got it */}
          <div className="mt-4 rounded-2xl border border-line p-3">
            <div className="flex items-end gap-[3px] h-12">
              {result.fills.map((f, i) => (
                <div key={i} className="flex-1 h-full rounded-sm bg-line flex items-end overflow-hidden" title={`${name(built.notes[i].semi)} · ${Math.round(f * 100)}%`}>
                  <div className={cx('w-full rounded-sm', f >= GOOD ? 'bg-main' : 'bg-sub/60')} style={{ height: `${Math.max(6, f * 100)}%` }} />
                </div>
              ))}
            </div>
            <div className="mt-2.5 grid grid-cols-3 divide-x divide-line">
              <Cell plain title="notes got" value={`${result.got}/${result.fills.length}`} />
              <Cell plain title="best row" value={String(result.streak)} />
              <Cell plain title="best score" value={`${result.best}%`} />
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => void start(level)} className={cx('inline-flex items-center justify-center gap-1.5 h-12 rounded-full text-[13px] font-medium bg-sub-alt text-text active:scale-[.98] transition-all', result.score < PASS && 'col-span-2')}><RotateCcw size={14} /> Again</button>
            {result.score >= PASS && (
              <button type="button" onClick={() => void start(level + 1)} className="inline-flex items-center justify-center gap-1.5 h-12 rounded-full text-[13px] font-semibold bg-main text-bg hover:opacity-90 active:scale-[.98] transition-all">Level {level + 1} <ArrowRight size={14} /></button>
            )}
          </div>
          <button type="button" onClick={() => setPhase('ready')} className="mt-1 h-9 text-[12px] text-sub hover:text-text">All levels</button>
        </div>
      )}
    </div>
  )
}

const Stars = ({ n, size }: { n: number; size: number }) => (
  <span className="inline-flex gap-[3px]">
    {[0, 1, 2].map((k) => <Star key={k} size={size} className={k < n ? 'fill-current text-main' : 'text-sub/30'} />)}
  </span>
)

/** Levels side by side: passed ones with their stars, the open one, and a few locked ahead. */
function LevelStrip({ level, open, best, pick }: { level: number; open: number; best?: Record<string, number>; pick: (n: number) => void }) {
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = row.current?.querySelector<HTMLElement>('[aria-current]')
    if (el && row.current) row.current.scrollTo({ left: el.offsetLeft - row.current.clientWidth / 2 + el.offsetWidth / 2 })
  }, [level])
  return (
    <div ref={row} className="relative flex gap-1.5 overflow-x-auto [scrollbar-width:none] -mx-4 px-4 sm:mx-0 sm:px-0 py-0.5">
      {Array.from({ length: open + 6 }, (_, k) => k + 1).map((n) => {
        const locked = n > open
        return (
          <button key={n} type="button" disabled={locked} onClick={() => pick(n)} aria-current={n === level ? 'true' : undefined} aria-label={`level ${n}${locked ? ', locked' : ''}`}
            className={cx('shrink-0 w-12 h-14 rounded-xl flex flex-col items-center justify-center gap-1 border transition-colors',
              n === level ? 'border-main bg-main/12 text-text' : 'border-line text-sub', locked && 'opacity-35')}>
            <span className="text-[15px] font-semibold tabular-nums leading-none">{n}</span>
            {locked ? <Lock size={9} /> : <Stars n={gameStars(best?.[n] ?? 0)} size={7} />}
          </button>
        )
      })}
    </div>
  )
}

/** The whole level at a glance: every note where it sits. */
function Roll({ level, name }: { level: GameLevel; name: (s: number) => string }) {
  const notes = stepsFor(level.notes.map((n) => n.semi)).filter((s) => s >= level.low && s <= level.high)
  const range = Math.max(1, level.high - level.low)
  const top = (s: number) => `${8 + (1 - (s - level.low) / range) * 78}%`
  return (
    <div className="relative h-28 mt-2 mx-4 mb-3" aria-hidden>
      {notes.map((s) => (
        <div key={s} className="absolute inset-x-0 flex items-center gap-1.5 -translate-y-1/2" style={{ top: top(s) }}>
          {(notes.length <= 8 || s === level.low || s === level.high || s === 0) && <span className="w-7 text-[9px] font-mono text-sub/70 leading-none">{name(s)}</span>}
          <span className="flex-1 h-px bg-line ml-auto" />
        </div>
      ))}
      <div className="absolute left-9 right-0 inset-y-0">
        {level.notes.map((n, i) => (
          <span key={i} className="absolute h-2 -translate-y-1/2 rounded-full bg-main/70" style={{ left: `${(n.start / level.length) * 100}%`, width: `${(n.dur / level.length) * 100}%`, top: top(n.semi) }} />
        ))}
      </div>
    </div>
  )
}

function Fact({ icon, value, text }: { icon: ReactNode; value: string; text: string }) {
  return (
    <div className="py-2.5 flex items-center justify-center gap-2">
      <span className="text-main">{icon}</span>
      <span className="text-[12.5px] text-text font-medium tabular-nums">{value}</span>
      <span className="text-[11px] text-sub">{text}</span>
    </div>
  )
}

function Cell({ title, value, strong, plain }: { title: string; value: string; strong?: boolean; plain?: boolean }) {
  return (
    <div className={cx(!plain && 'rounded-xl bg-sub-alt/60 py-1.5')}>
      <div className="text-[9px] uppercase tracking-[0.14em] text-sub">{title}</div>
      <div className={cx('leading-tight font-semibold tabular-nums', strong ? 'text-[20px] text-text' : 'text-[15px] text-text/80')}>{value}</div>
    </div>
  )
}

/** The moving lane. Redraws every frame from the run; React only hears what changed in the numbers. */
function Lane({ run, startAt, bar, p, level, onHud, onEnd }: {
  run: React.RefObject<GameRun | null>; startAt: React.RefObject<number>; bar: React.RefObject<HTMLDivElement | null>
  p: Progress; level: GameLevel; onHud: (h: Hud) => void; onEnd: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const end = useRef(onEnd)
  end.current = onEnd

  useEffect(() => {
    const el = canvas.current!
    const g = el.getContext('2d')!
    const css = getComputedStyle(el)
    const colour = (n: string) => css.getPropertyValue(n).trim()
    const main = colour('--main'), main2 = colour('--main-2') || main, voice = colour('--voice') || main
    const text = colour('--text'), sub = colour('--sub'), card = colour('--sub-alt'), bg = colour('--bg')
    const font = css.fontFamily
    // the view: a little room under the lowest and over the highest note
    const lo = level.low - 2.2
    const hi = level.high + 2.2
    const lines = stepsFor(level.notes.map((n) => n.semi)).filter((s) => s > lo && s < hi)
    const pops: { at: number; semi: number }[] = [] // a ring where a note was got
    let judged = 0
    let streak = 0
    let sent = ''
    let raf = 0

    const frame = () => {
      const r = run.current
      if (!r) return
      const w = el.clientWidth, h = el.clientHeight
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
        el.width = Math.round(w * dpr)
        el.height = Math.round(h * dpr)
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, w, h)
      const now = performance.now() / 1000 - startAt.current!
      const gutter = 34
      const mark = Math.round(gutter + (w - gutter) * 0.24)
      const px = (w - mark) / level.ahead // pixels per second
      const X = (t: number) => mark + (t - now) * px
      const semi = h / (hi - lo)
      const Y = (s: number) => h - (s - lo) * semi
      const tall = Math.max(22, Math.min(44, ((level.tol * 2) / 100) * semi))

      // notes finished since the last frame: count the streak, mark the good ones
      while (judged < level.notes.length && now > level.notes[judged].start + level.notes[judged].dur + 0.15) {
        if (r.fill(judged) >= GOOD) {
          streak++
          pops.push({ at: now, semi: level.notes[judged].semi })
        } else streak = 0
        judged++
      }
      // the note you're on, or the one coming
      let i = level.notes.findIndex((n) => now < n.start + n.dur)
      if (i < 0) i = level.notes.length - 1
      const target = level.notes[i]

      // the row of the note to sing, lit across the lane
      g.globalAlpha = 0.07
      g.fillStyle = main
      g.fillRect(0, Y(target.semi) - tall / 2, w, tall)

      // the scale: a line for each note, named on the left
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 1
      for (const s of lines) {
        const y = Math.round(Y(s)) + 0.5
        g.globalAlpha = s === 0 || s === 12 ? 0.16 : 0.07
        g.strokeStyle = text
        g.beginPath()
        g.moveTo(gutter, y)
        g.lineTo(w, y)
        g.stroke()
        const l = label(s, p.notation, p.home)
        g.globalAlpha = 1
        g.fillStyle = s === target.semi ? main : sub
        g.font = `${s === target.semi ? 600 : 400} 10.5px ${font}`
        g.fillText(l.text, gutter / 2, y)
        if (l.oct) {
          g.beginPath()
          g.arc(gutter / 2, y + (l.oct > 0 ? -8 : 8), 1.3, 0, Math.PI * 2)
          g.fill()
        }
      }
      g.globalAlpha = 0.09
      g.fillStyle = text
      g.fillRect(gutter, 0, 1, h)
      // seconds passing
      g.globalAlpha = 0.045
      for (let t = Math.ceil(now - (mark - gutter) / px); X(t) < w; t++) g.fillRect(Math.round(X(t)), 0, 1, h)

      // the blocks
      g.save()
      g.beginPath()
      g.rect(gutter + 1, 0, w - gutter, h)
      g.clip()
      for (let k = 0; k < level.notes.length; k++) {
        const n = level.notes[k]
        const x = X(n.start), width = n.dur * px
        if (x > w || x + width < gutter) continue
        const y = Y(n.semi) - tall / 2
        const live = now >= n.start && now < n.start + n.dur
        const past = now >= n.start + n.dur
        const fill = r.fill(k)
        const radius = Math.min(11, tall / 2)
        const shape = () => {
          g.beginPath()
          g.roundRect(x, y, width, tall, radius)
        }
        g.globalAlpha = 1
        g.fillStyle = card
        shape()
        g.fill()
        // a faint wash of the theme, then what you've filled
        const paint = g.createLinearGradient(x, 0, x + width, 0)
        paint.addColorStop(0, main)
        paint.addColorStop(1, main2)
        g.fillStyle = paint
        g.globalAlpha = past ? 0.05 : 0.14
        shape()
        g.fill()
        if (fill > 0) {
          g.save()
          shape()
          g.clip()
          g.globalAlpha = past && fill < GOOD ? 0.3 : 0.62
          g.fillRect(x, y, width * fill, tall)
          g.restore()
        }
        g.globalAlpha = live ? 1 : past ? 0.3 : 0.55
        g.strokeStyle = past && fill < GOOD ? sub : main
        g.lineWidth = live ? 2 : 1
        shape()
        g.stroke()

        const nm = label(n.semi, p.notation, p.home)
        const size = Math.min(14, Math.max(11, tall * 0.46))
        g.globalAlpha = past ? 0.6 : 1
        g.fillStyle = text
        g.font = `600 ${size}px ${font}`
        // the name stays readable while its block slides off the left edge
        const cx0 = Math.max(x + Math.min(width / 2, 22), Math.min(gutter + 18, x + width - 16))
        g.fillText(nm.text, cx0, Y(n.semi) + 0.5)
        if (nm.oct) {
          g.beginPath()
          g.arc(cx0, Y(n.semi) + (nm.oct > 0 ? -1 : 1) * (size * 0.72), 1.5, 0, Math.PI * 2)
          g.fill()
        }
        if (past && fill >= GOOD) {
          // got it: a tick in the corner
          g.strokeStyle = text
          g.lineWidth = 1.8
          g.beginPath()
          g.moveTo(x + width - 16, Y(n.semi))
          g.lineTo(x + width - 12.5, Y(n.semi) + 3.5)
          g.lineTo(x + width - 7, Y(n.semi) - 3.5)
          g.stroke()
        }
      }

      // the marker you sing at
      g.globalAlpha = r.on ? 0.95 : 0.45
      g.fillStyle = r.on ? main : sub
      g.fillRect(mark - 1, 0, 2, h)
      for (const [y0, dir] of [[0, 1], [h, -1]] as const) {
        g.beginPath()
        g.moveTo(mark - 6, y0)
        g.lineTo(mark + 6, y0)
        g.lineTo(mark, y0 + 7 * dir)
        g.fill()
      }

      // rings where notes were got
      for (let k = pops.length - 1; k >= 0; k--) {
        const age = (now - pops[k].at) / 0.6
        if (age >= 1) {
          pops.splice(k, 1)
          continue
        }
        g.globalAlpha = (1 - age) * 0.8
        g.strokeStyle = main
        g.lineWidth = 2
        g.beginPath()
        g.arc(mark, Y(pops[k].semi), 8 + age * 26, 0, Math.PI * 2)
        g.stroke()
      }

      // your voice: the last moments, ending at the marker
      const trail = r.trail
      while (trail.length && trail[0].t < now - mark / px - 0.3) trail.shift()
      const clampY = (s: number) => Math.max(6, Math.min(h - 6, Y(s)))
      g.globalAlpha = 1
      g.strokeStyle = voice
      g.lineWidth = 3
      g.lineJoin = 'round'
      g.lineCap = 'round'
      g.beginPath()
      let down = false
      for (const pt of trail) {
        if (pt.y === null) {
          down = false
          continue
        }
        if (down) g.lineTo(X(pt.t), clampY(pt.y))
        else g.moveTo(X(pt.t), clampY(pt.y))
        down = true
      }
      g.stroke()
      const head = trail.at(-1)
      const singing = !!head && head.y !== null
      if (singing) {
        const x = X(head.t), y = clampY(head.y!)
        g.fillStyle = r.on ? main : voice
        g.beginPath()
        g.arc(x, y, 6, 0, Math.PI * 2)
        g.fill()
        g.lineWidth = 2.5
        g.strokeStyle = bg
        g.stroke()
        if (r.on) {
          g.lineWidth = 1.5
          g.strokeStyle = main
          g.beginPath()
          g.arc(x, y, 10, 0, Math.PI * 2)
          g.stroke()
        }
      }
      g.restore()
      g.globalAlpha = 1

      if (bar.current) bar.current.style.width = `${Math.max(0, Math.min(1, now / level.length)) * 100}%`
      const say: Hud['say'] = now < -0.3 ? '' : r.on ? 'on' : !singing ? 'sing' : head.y! < target.semi - level.tol / 100 ? 'higher' : head.y! > target.semi + level.tol / 100 ? 'lower' : 'on'
      const hud: Hud = { score: r.score, count: now < 0 ? Math.ceil(-now) : 0, i, streak, say }
      const key = Object.values(hud).join()
      if (key !== sent) {
        sent = key
        onHud(hud)
      }
      if (now > level.length + 0.7) {
        end.current()
        return
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
    // a round keeps its level, notation and home from start to end
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // as tall as the screen allows, with the numbers above and below still in view
  return <canvas ref={canvas} className="block w-full h-[calc(100dvh-250px)] min-h-[260px] max-h-[520px]" aria-label="notes to sing" />
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, Crown, Eye, Mic, Pencil, Timer, Trophy } from 'lucide-react'
import { Google } from '../components/SignInCard'
import { analyzer, localDay, type ActivityDay, type HistoryTest, type MyProfile, type ProfileTotals, type PublicProfile } from '../api/analyzer'
import { signInWithGoogle, useAuth } from '../auth/firebase'
import { METRIC_LABELS } from '../lib/evaluation'
import { tidyTitle } from '../lib/titles'
import { cx, Pager, Tip, usePaged } from '../components/ui'
import type { MetricKey } from '../lib/types'
import { go, navigate } from './router'
import { LetterAvatar } from '../components/LetterAvatar'
import { About, AboutEditor } from '../components/ProfileAbout'
import { ProfileVoice } from './Voice'
import { CourseStats } from '../practice/CourseStats'
import { Cover } from '../components/Cover'
import { COLUMN, COLUMNS, Panel, PILL, PRIMARY, Tile } from './parts'
import { NextSongs, openSong, Skills, SongProgress, ThisWeek } from './Progress'

const pct = (v: number | null | undefined) => (v == null ? '–' : `${(v * 100).toFixed(2)}%`)
const num = (n: number) => n.toLocaleString('en-IN')

/** 2 h 05 min · 14 min · 40 s */
function spent(s: number): string {
  if (s < 60) return `${Math.round(s)} s`
  const h = Math.floor(s / 3600)
  const m = Math.round((s % 3600) / 60)
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`
}
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
const dateOf = (day: string) => new Date(`${day}T12:00:00`)
const shortDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const longDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** Days in a row you sang, up to today (or yesterday, while today is still ahead of you). */
function streak(days: ActivityDay[]): number {
  const sang = new Set(days.filter((d) => d.tests > 0 || d.seconds > 0).map((d) => d.day))
  const d = new Date()
  if (!sang.has(localDay(d))) d.setDate(d.getDate() - 1)
  let n = 0
  while (sang.has(localDay(d))) {
    n++
    d.setDate(d.getDate() - 1)
  }
  return n
}

/** Who this is: the picture, the name, their voice and when they joined, their bio and links; what you can do on the right. */
function Header({ who, joined, voice, about, actions }: {
  who: { username: string; photo: string | null }
  joined: number | null
  /** the voice type, on the line under the name */
  voice?: React.ReactNode
  /** the bio and links (or your editor for them) */
  about?: React.ReactNode
  actions?: React.ReactNode
}) {
  const cls = 'w-16 h-16 sm:w-20 sm:h-20 text-xl sm:text-2xl rounded-full shrink-0 object-cover'
  return (
    <header className="mb-1.5 sm:mb-3">
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-4 sm:gap-x-5 gap-y-4">
        {who.photo ? <img src={who.photo} alt="" referrerPolicy="no-referrer" className={cls} /> : <LetterAvatar name={who.username} className={cls} />}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[23px] sm:text-[32px] font-semibold tracking-[-0.03em] leading-tight text-text">{who.username}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] sm:text-[14px] text-sub leading-snug">
            {voice}
            {voice && joined ? <span aria-hidden className="opacity-50">·</span> : null}
            {joined ? <span>Joined {longDate(new Date(joined * 1000))}</span> : null}
          </div>
        </div>
        {actions && <div className="flex gap-2 w-full sm:w-auto [&>*]:flex-1 sm:[&>*]:flex-none">{actions}</div>}
      </div>
      {about && <div className="empty:hidden sm:pl-[6.25rem]">{about}</div>}
    </header>
  )
}

/** The four numbers that say how it is going (the same for everyone who looks). */
function Totals({ t, days }: { t: ProfileTotals; days: ActivityDay[] }) {
  const n = streak(days)
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      <Tile label="Average score" value={pct(t.average)} sub={t.last10 != null && t.testsFinished > 10 ? `Last 10: ${pct(t.last10)}` : ''} />
      <Tile label="Tests finished" value={num(t.testsFinished)} sub={t.testsStarted > t.testsFinished ? `${num(t.testsStarted)} started` : ''} />
      {/* tests from before time was kept count none, so no time at all is a dash, not "0 s" */}
      <Tile label="Time singing" value={t.seconds > 0 ? spent(t.seconds) : '–'} />
      <Tile label="Streak" value={`${n} ${n === 1 ? 'day' : 'days'}`} sub={n > 0 ? 'in a row' : ''} />
    </div>
  )
}

/**
 * The leaderboard, for this singer: how often they made today's top and the practice-today
 * 100, and their all-time practice place. Only what they've reached is shown (nothing: no panel).
 */
function Places({ t, className }: { t: ProfileTotals; className?: string }) {
  const top = t.topPlaces ?? 0
  const days = t.practiceDays ?? 0
  const rows = [
    top > 0 && { icon: Crown, tone: 'text-main', label: 'Best takes', sub: `${num(top)} ${top === 1 ? 'place' : 'places'}`, value: t.bestPlace, to: '/top' },
    days > 0 && { icon: Timer, tone: 'text-flat', label: 'Practice today', sub: `${num(days)} ${days === 1 ? 'day' : 'days'}`, value: t.bestPracticePlace, to: '/top?board=today' },
    t.allTimePlace && { icon: Trophy, tone: 'text-sharp', label: 'Practice, all time', sub: 'Place now', value: t.allTimePlace, to: '/top?board=all' },
  ].filter((r) => !!r)
  if (!rows.length) return null
  return (
    <Panel title="Leaderboard" note="Best place" className={className}>
      <ul className="-mx-2 -mb-1.5">
        {rows.map((r) => (
          <li key={r.label}>
            <button type="button" onClick={() => navigate(r.to)} className="w-full flex items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-sub-alt transition-colors">
              <span className={cx('w-9 h-9 rounded-full bg-bg/60 flex items-center justify-center shrink-0', r.tone)}><r.icon size={16} /></span>
              <span className="flex-1 min-w-0">
                <span className="block truncate text-[14px] text-text">{r.label}</span>
                <span className="block truncate text-[12px] text-sub">{r.sub}</span>
              </span>
              <span className="text-[17px] font-semibold tracking-tight tabular-nums text-text">{r.value ? `#${r.value}` : ''}</span>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

/**
 * The last year, a square per day, brighter the longer you sang that day. Tap or hover a
 * day for its numbers. Fills the width on a big screen; scrolls on a phone (latest first).
 */
function ActivityCalendar({ days, className }: { days: ActivityDay[]; className?: string }) {
  const by = useMemo(() => new Map(days.map((d) => [d.day, d])), [days])
  const [picked, setPicked] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  // 53 weeks, Sunday first, ending today
  const cells = useMemo(() => {
    const end = new Date()
    const d = new Date(end)
    d.setDate(d.getDate() - d.getDay() - 52 * 7)
    const out: string[] = []
    for (; d <= end; d.setDate(d.getDate() + 1)) out.push(localDay(d))
    return out
  }, [])
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const end = () => (el.scrollLeft = el.scrollWidth)
    end()
    const ro = new ResizeObserver(end)
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild) // the grid itself changes width with the screen
    const stop = () => ro.disconnect()
    el.addEventListener('pointerdown', stop, { once: true }) // once you scroll it yourself, it's yours
    return stop
  }, [])
  const active = days.filter((d) => d.seconds > 0 || d.tests > 0).length
  // by time sung; a day with no time known (tests from before it was kept) by its number of tests
  const level = (d?: ActivityDay) =>
    !d ? 0 : d.seconds <= 0 ? (d.tests <= 0 ? 0 : d.tests < 3 ? 1 : d.tests < 6 ? 2 : d.tests < 11 ? 3 : 4) : d.seconds < 5 * 60 ? 1 : d.seconds < 15 * 60 ? 2 : d.seconds < 40 * 60 ? 3 : 4
  const shade = ['bg-line', 'bg-main/35', 'bg-main/55', 'bg-main/80', 'bg-main']
  const p = picked ? by.get(picked) : null
  return (
    <Panel title="Activity" note={`${active} ${active === 1 ? 'day' : 'days'} in the last year`} className={className}>
      <div ref={scroller} className="overflow-x-auto md:overflow-visible p-0.5 pb-1 -mx-0.5" onMouseLeave={() => setPicked(null)}>
        <div className="grid grid-rows-7 grid-flow-col auto-cols-[9px] md:auto-cols-fr gap-[2px] md:gap-[3px] w-max md:w-full">
          {cells.map((day) => (
            <button
              key={day}
              type="button"
              aria-label={day}
              onMouseEnter={() => setPicked(day)}
              onClick={() => setPicked(day)}
              className={cx('aspect-square w-full rounded-[2px] md:rounded-[3px]', shade[level(by.get(day))], picked === day && 'ring-1 ring-text')}
            />
          ))}
        </div>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2 text-[12px] text-sub min-h-4">
        <span className="truncate">
          {picked
            ? `${dateOf(picked).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${p ? `${p.seconds > 0 ? `${spent(p.seconds)} · ` : ''}${p.tests} ${p.tests === 1 ? 'test' : 'tests'}` : 'No singing'}`
            : ''}
        </span>
        <span className="flex items-center gap-[3px] shrink-0">
          <span className="mr-0.5">Less</span>
          {shade.map((c) => (
            <span key={c} className={cx('w-2 h-2 rounded-[2px]', c)} />
          ))}
          <span className="ml-0.5">More</span>
        </span>
      </div>
    </Panel>
  )
}

/**
 * Every scored test, oldest on the left: a dot per test, the running average of the last
 * 10 as a smooth line, your overall average dashed. Hover or tap for the test.
 */
function ScoreChart({ history, className }: { history: HistoryTest[]; className?: string }) {
  const pts = useMemo(() => history.filter((h) => h.score != null).slice(0, 300).reverse(), [history])
  const box = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(600)
  const [at, setAt] = useState<number | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    // a tap anywhere off the chart puts its details away (phones have no "mouse left")
    const away = (e: PointerEvent) => !el.contains(e.target as Node) && setAt(null)
    window.addEventListener('pointerdown', away, true)
    return () => {
      ro.disconnect()
      window.removeEventListener('pointerdown', away, true)
    }
  }, [])
  if (pts.length < 2) return null
  const phone = w < 500
  const H = phone ? 160 : 220
  const L = 26 // room for the score labels
  const R = 6
  const T = 8
  const B = 18 // room for the dates
  const x = (i: number) => L + (i / (pts.length - 1)) * (w - L - R)
  const y = (v: number) => T + (1 - v) * (H - T - B)
  const scores = pts.map((h) => h.score!)
  const avg = scores.reduce((a, b) => a + b, 0) / scores.length
  const run = scores.map((_, i) => {
    const s = scores.slice(Math.max(0, i - 9), i + 1)
    return s.reduce((a, b) => a + b, 0) / s.length
  })
  const path = (vals: number[]) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  const dates = [0, Math.floor((pts.length - 1) / 2), pts.length - 1]
  const pick = (clientX: number) => {
    const r = box.current!.getBoundingClientRect()
    const i = Math.round(((clientX - r.left - L) / (w - L - R)) * (pts.length - 1))
    setAt(Math.max(0, Math.min(pts.length - 1, i)))
  }
  const h = at !== null ? pts[at] : null
  const t = h ? tidyTitle(h.title ?? '', h.artist ?? '') : null
  const dot = pts.length > 120 ? 1.5 : 2.2
  return (
    <Panel title="Scores" className={className}
        note={
          <span className="flex items-center gap-2.5">
            <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-sub" />Test</span>
            <span className="flex items-center gap-1"><span className="w-3 h-[2px] rounded bg-main" />Last 10</span>
            <span className="flex items-center gap-1"><span className="w-3 border-t border-dashed border-sub" />Average</span>
          </span>
        }>
      <div
        ref={box}
        className="relative touch-pan-y select-none"
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setAt(null)}
      >
        <svg width={w} height={H} className="block overflow-visible">
          {[0, 0.25, 0.5, 0.75, 1].map((g) => (
            <g key={g}>
              <line x1={L} x2={w - R} y1={y(g)} y2={y(g)} stroke="var(--line)" strokeWidth={1} />
              <text x={L - 6} y={y(g) + 3} textAnchor="end" fontSize={11} fill="var(--sub)">{g * 100}</text>
            </g>
          ))}
          {dates.map((i, k) => (
            <text key={k} x={x(i)} y={H - 4} textAnchor={k === 0 ? 'start' : k === 2 ? 'end' : 'middle'} fontSize={11} fill="var(--sub)">
              {shortDate(dateOf(pts[i].day))}
            </text>
          ))}
          <line x1={L} x2={w - R} y1={y(avg)} y2={y(avg)} stroke="var(--sub)" strokeWidth={1} strokeDasharray="3 3" />
          <path d={path(scores)} fill="none" stroke="var(--sub)" strokeOpacity={0.35} strokeWidth={1} />
          {scores.map((v, i) => (
            <circle key={i} cx={x(i)} cy={y(v)} r={dot} fill="var(--sub)" fillOpacity={0.8} />
          ))}
          <path d={path(run)} fill="none" stroke="var(--main)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {at !== null && (
            <>
              <line x1={x(at)} x2={x(at)} y1={T} y2={H - B} stroke="var(--sub)" strokeOpacity={0.5} strokeWidth={1} />
              <circle cx={x(at)} cy={y(scores[at])} r={4} fill="var(--main)" stroke="var(--bg)" strokeWidth={2} />
            </>
          )}
        </svg>
        {h && t && (
          <div
            className="absolute top-0 pointer-events-none rounded-lg surface shadow-lg px-2.5 py-1.5 text-[12px] leading-snug max-w-[11rem] sm:max-w-[14rem]"
            style={x(at!) > w / 2 ? { right: w - x(at!) + 8 } : { left: x(at!) + 8 }}
          >
            <div className="text-text font-medium tabular-nums">{pct(h.score)}</div>
            <div className="text-text truncate">{t.title || 'A song'}</div>
            <div className="text-sub">
              {longDate(dateOf(h.day))}
              {h.seconds > 0 && ` · ${clock(h.seconds)}`}
            </div>
          </div>
        )}
      </div>
    </Panel>
  )
}

/** Every finished test, newest first: the song, how long, when, and the score. */
function History({ history, className }: { history: HistoryTest[]; className?: string }) {
  const page = usePaged(history, null, 8)
  if (!history.length) return null
  return (
    <Panel title="History" note={`${num(history.length)} ${history.length === 1 ? 'test' : 'tests'}`} className={className}>
      <ul className="-mx-2">
        {page.items.map((h) => {
          const t = tidyTitle(h.title ?? '', h.artist ?? '')
          const parts = Object.entries(h.scores ?? {}).filter(([k, v]) => k !== 'overall' && v != null && k in METRIC_LABELS) as [MetricKey, number][]
          return (
            <li key={h.id} className="flex items-center gap-3 rounded-xl px-2 hover:bg-sub-alt transition-colors">
              <button type="button" onClick={() => h.songId && openSong(h.songId)} disabled={!h.songId} className="flex-1 min-w-0 py-1.5 flex items-center gap-3 text-left disabled:cursor-default">
                <Cover id={h.songId} className="w-10 shrink-0 rounded-lg" />
                <span className="min-w-0">
                  <span className="block truncate text-[14px] text-text">{t.title || 'A song'}</span>
                  <span className="block truncate text-[12px] text-sub">{t.artist || shortDate(dateOf(h.day))}</span>
                </span>
              </button>
              <span className="hidden sm:block w-12 text-right text-[12.5px] tabular-nums text-sub">{h.seconds > 0 ? clock(h.seconds) : ''}</span>
              <span className="shrink-0 w-14 text-right text-[12.5px] tabular-nums text-sub whitespace-nowrap">{shortDate(dateOf(h.day))}</span>
              <Tip tip={parts.length ? <div className="flex flex-col gap-0.5">{parts.map(([k, v]) => <span key={k}><span className="capitalize">{METRIC_LABELS[k]}</span>: {pct(v)}</span>)}</div> : 'Overall score'}>
                <span className="shrink-0 w-[3.6rem] text-right text-[14px] font-medium tabular-nums text-text">{pct(h.score)}</span>
              </Tip>
            </li>
          )
        })}
      </ul>
      <Pager at={page.at} pages={page.pages} onPage={page.go} />
    </Panel>
  )
}

/** The shape of a profile while it loads. */
function Loading({ error }: { error: string | null }) {
  if (error) return <p className="rounded-2xl bg-sub-alt/50 p-5 text-[14px] text-sub">{error}</p>
  return (
    <div aria-label="loading">
      <div className="flex items-center gap-4 sm:gap-5">
        <span className="w-16 h-16 sm:w-20 sm:h-20 rounded-full skeleton" />
        <span><span className="block h-6 w-40 rounded skeleton" /><span className="mt-2 block h-3.5 w-28 rounded skeleton" /></span>
      </div>
      <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">{[0, 1, 2, 3].map((i) => <span key={i} className="h-24 rounded-2xl skeleton" />)}</div>
      <span className="mt-4 block h-56 rounded-2xl skeleton" />
    </div>
  )
}

/** Made-up tests that get better, for the picture on the signed-out page. */
const EXAMPLE: HistoryTest[] = Array.from({ length: 26 }, (_, i) => {
  const day = new Date()
  day.setDate(day.getDate() - i * 2)
  const score = 0.84 - i * 0.012 + Math.sin(i * 2.4) * 0.07
  return { id: i, day: localDay(day), at: day.getTime() / 1000, songId: null, title: 'An example', artist: '', seconds: 0, score, scores: null }
})

/** Not signed in: what you'd keep, and a picture of it. */
function SignedOut() {
  return (
    <div className="lg:min-h-[58vh] grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] items-center gap-8 lg:gap-16 pt-2 sm:pt-6">
      <div>
        <h1 className="text-[29px] sm:text-[42px] font-semibold tracking-[-0.035em] leading-[1.08] text-text">See yourself get better</h1>
        <p className="mt-3 max-w-md text-[15px] sm:text-[16px] text-sub leading-relaxed">
          Sign in to keep every score, the days you sang, the songs you like and your name on the leaderboard. It’s free.
        </p>
        <button type="button" onClick={() => void signInWithGoogle()}
          className="mt-6 w-full sm:w-auto h-12 px-7 rounded-full bg-text text-bg text-[15px] font-medium flex items-center justify-center gap-2.5 hover:opacity-90 active:scale-[.98] transition-all">
          <Google /> Continue with Google
        </button>
      </div>
      <div aria-hidden className="min-w-0 pointer-events-none select-none flex flex-col gap-3 sm:gap-4">
        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          <Tile label="Average" value="74%" />
          <Tile label="Streak" value="6 days" />
          <Tile label="Best place" value="#12" />
        </div>
        <ScoreChart history={EXAMPLE} />
        <p className="text-center text-[12px] text-sub">An example</p>
      </div>
    </div>
  )
}

/** Your profile: who you are on Lemody, how much you've sung, how you're doing, and every test. */
export function ProfilePage() {
  const auth = useAuth()
  const [data, setData] = useState<MyProfile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const signedIn = auth.status === 'signed-in'
  useEffect(() => {
    if (!signedIn) return
    let live = true
    analyzer.profile().then((d) => live && setData(d), (e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [signedIn])
  if (auth.status === 'signed-out') return <SignedOut />
  return data ? <ProfileView data={data} onChange={setData} /> : <Loading error={error} />
}

/** A signed-in singer's own profile, once loaded. */
export function ProfileView({ data, onChange }: { data: MyProfile; onChange: (d: MyProfile) => void }) {
  const [editing, setEditing] = useState(false)
  const h = data.history
  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <Header who={{ username: data.username, photo: data.photo }} joined={data.joined}
        voice={<ProfileVoice voice={data.voice} mine />}
        about={<AboutEditor username={data.username} bio={data.bio ?? ''} links={data.links ?? []} editing={editing}
          onClose={() => setEditing(false)} onSaved={(v) => onChange({ ...data, ...v })} />}
        actions={!editing && (
          <>
            <button type="button" onClick={() => setEditing(true)} className={PILL}><Pencil size={13} /> Edit profile</button>
            <Tip tip="Others see your name, picture, voice type and numbers. Never which songs you sang, and never your voice.">
              <a href={`/u/${data.username}`} onClick={go} className={PILL}><Eye size={14} /> Public page</a>
            </Tip>
          </>
        )} />
      <Totals t={data} days={data.days} />
      {!h.length && (
        <Panel className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
          <span className="w-12 h-12 rounded-2xl bg-main/10 text-main hidden sm:flex items-center justify-center shrink-0"><Mic size={20} /></span>
          <div className="flex-1 min-w-0">
            <h2 className="text-[17px] font-semibold tracking-tight text-text">Sing your first song</h2>
            <p className="mt-0.5 text-[14px] text-sub">Finish one and your scores, skills and history start here.</p>
          </div>
          <a href="/" onClick={go} className={PRIMARY}>Pick a song <ChevronRight size={16} /></a>
        </Panel>
      )}
      <div className={COLUMNS}>
        <div className={COLUMN}>
          <ScoreChart history={h} className="order-2" />
          <Skills history={h} className="order-3" />
          <ActivityCalendar days={data.days} className="order-4" />
          <SongProgress history={h} className="order-6" />
          <History history={h} className="order-9" />
        </div>
        <div className={COLUMN}>
          <ThisWeek history={h} className="order-1" />
          <Places t={data} className="order-5" />
          <CourseStats className="order-8" />
          {h.length > 0 && <NextSongs history={h} className="order-7" />}
        </div>
      </div>
    </div>
  )
}

/** Someone's profile, as anyone sees it: name, picture, when they joined, their numbers and the days they sang. */
export function UserPage({ username }: { username: string }) {
  const [data, setData] = useState<PublicProfile | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setData(null)
    setError(null)
    analyzer.user(username).then((d) => live && setData(d), (e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [username])
  if (!data) return <Loading error={error} />
  const placed = (data.topPlaces ?? 0) > 0 || (data.practiceDays ?? 0) > 0 || !!data.allTimePlace
  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <Header who={data} joined={data.joined} voice={data.voice ? <ProfileVoice voice={data.voice} /> : undefined}
        about={<About bio={data.bio ?? ''} links={data.links ?? []} />} />
      <Totals t={data} days={data.days} />
      <div className={placed ? COLUMNS : 'contents'}>
        <ActivityCalendar days={data.days} />
        <Places t={data} />
      </div>
    </div>
  )
}

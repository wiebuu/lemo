import { useEffect, useState, useCallback, useRef } from 'react'
import { ChevronRight, Crown, Lock, MicVocal, Play } from 'lucide-react'
import { analyzer, type PracticeBoardData, type SiteStats, type TopBoard, type TopEntry } from '../api/analyzer'
import { useAuth } from '../auth/firebase'
import { formatTime } from '../lib/music'
import { tidyTitle } from '../lib/titles'
import { studio } from '../state/studio'
import { cx, InfoTip, Pager, usePaged } from '../components/ui'
import { MyPlaces } from '../components/MyPlaces'
import { takeWanted } from './topPlace'
import { SingerName, SingerPhoto } from '../components/SingerName'
import { LetterAvatar } from '../components/LetterAvatar'
import { go, navigate } from './router'

const pct = (v: number) => `${(v * 100).toFixed(2)}%`

/** Loads something for a page once (signed in or a guest); offline, it says so instead. */
function useLoad<T>(load: () => Promise<T>): { data: T | null; error: string | null } {
  const auth = useAuth()
  const [state, setState] = useState<{ data: T | null; error: string | null }>({ data: null, error: null })
  const ready = auth.status !== 'loading' // a signed-in reader's own takes are marked as theirs
  useEffect(() => {
    if (!ready) return
    let live = true
    load().then((data) => live && setState({ data, error: null }), (e: Error) => live && setState({ data: null, error: e.message }))
    return () => {
      live = false
    }
  }, [ready]) // eslint-disable-line react-hooks/exhaustive-deps
  return state
}

function until(t: number): string {
  const s = Math.max(0, t - Date.now() / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h} h ${m} min` : `${m} min`
}

function ago(at: number): string {
  const s = Math.max(0, Date.now() / 1000 - at)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  return `${Math.floor(s / 3600)} h ago`
}

function Avatar({ e }: { e: Pick<TopEntry, 'name' | 'photo' | 'username'> }) {
  return <SingerPhoto name={e.name} username={e.username}>{e.photo ? (
    <img src={e.photo} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-7 h-7 sm:w-9 sm:h-9 rounded-full shrink-0" />
  ) : (
    e.username ? (
      <LetterAvatar name={e.name} className="w-7 h-7 sm:w-9 sm:h-9" />
    ) : (  // a guest keeps the plain Lemody tile
      <span className="w-7 h-7 sm:w-9 sm:h-9 rounded-full bg-sub-alt text-text text-[12px] sm:text-[15px] flex items-center justify-center shrink-0">{e.name.trim().charAt(0).toUpperCase() || '?'}</span>
    )
  )}</SingerPhoto>
}

type Board = 'top' | 'today' | 'all'
const BOARDS: { id: Board; label: string; short: string }[] = [
  { id: 'top', label: 'today’s top', short: 'top songs' },
  { id: 'today', label: 'practice today', short: 'today' },
  { id: 'all', label: 'practice all time', short: 'all time' },
]
const PER_PAGE = 10

/** A row's height with the gap under it, px (phones / bigger screens). */
const ROW = { phone: 46, wide: 52 }

/**
 * As many rows (up to ten) as the space left on the screen holds, so the board never scrolls
 * and the footer stays in sight. Give the returned ref to the box that takes up that space.
 */
function useFit(): [(el: HTMLDivElement | null) => void, number] {
  const [n, setN] = useState(PER_PAGE)
  const watch = useRef<ResizeObserver | null>(null)
  const ref = useCallback((el: HTMLDivElement | null) => {
    watch.current?.disconnect()
    if (!el) return
    const row = () => (window.innerWidth < 640 ? ROW.phone : ROW.wide)
    // computers: all ten, big enough to read from across the desk (the page scrolls if it must)
    const fit = () => setN(Math.max(3, Math.min(PER_PAGE, Math.floor(el.clientHeight / row()))))
    watch.current = new ResizeObserver(fit)
    watch.current.observe(el)
    fit()
  }, [])
  return [ref, n]
}

/** One row of a board. */
const ROW_BOX = 'h-11 sm:h-12 flex items-center gap-2 sm:gap-4 px-2 sm:px-4 rounded-xl sm:rounded-2xl'

/** Hours and minutes of practice, short. */
function practised(s: number): string {
  const m = Math.round(s / 60)
  if (m < 60) return `${Math.max(1, m)} min`
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`
}

/** The leaderboard: today's best takes, and who practised longest today and of all time. */
export function TopPage() {
  // /top?board=today or =all opens that tab (from a profile's counters); the address follows the tab
  const [board, setBoardState] = useState<Board>(() => {
    const b = new URLSearchParams(location.search).get('board')
    return b === 'today' || b === 'all' ? b : 'top'
  })
  const setBoard = (b: Board) => {
    setBoardState(b)
    history.replaceState(history.state, '', b === 'top' ? '/top' : `/top?board=${b}`)
  }
  return (
    <>
      <div className="not-prose flex gap-1 p-1 mb-2 sm:mb-3 self-stretch sm:self-start shrink-0 rounded-full bg-sub-alt/60 w-full sm:w-auto sm:inline-flex" role="tablist">
        {BOARDS.map((b) => (
          <button key={b.id} type="button" role="tab" aria-selected={board === b.id} onClick={() => setBoard(b.id)}
            className={cx('flex-1 sm:flex-none rounded-full px-2 sm:px-5 py-1.5 sm:py-2 text-[12px] sm:text-sm whitespace-nowrap transition-colors',
              board === b.id ? 'bg-main text-bg font-medium' : 'text-sub hover:text-text')}>
            <span className="sm:hidden">{b.short}</span><span className="hidden sm:inline">{b.label}</span>
          </button>
        ))}
      </div>
      {board === 'top' ? <TopTakes /> : <PracticeBoard key={board} kind={board} />}
    </>
  )
}

/** Today's top: the best 100 takes; open one to see and hear how they sang it. */
function TopTakes() {
  const { data, error } = useLoad<TopBoard>(analyzer.top)
  const entries = data?.entries ?? []
  const [room, per] = useFit()
  const page = usePaged(entries, null, per)
  const [flash, setFlash] = useState<string | null>(null)
  /** turn to a take's page, bring its row to the middle of the screen and light it up for a moment */
  const show = (id: string) => {
    const i = entries.findIndex((e) => e.id === id)
    if (i < 0) return
    page.go(Math.floor(i / per))
    setFlash(id)
    setTimeout(() => setFlash((f) => (f === id ? null : f)), 2600)
  }
  // opened from "#4 on today's top" (your profile, a result): straight to that row
  useEffect(() => {
    if (!data) return
    const id = takeWanted()
    if (id) show(id)
  }, [data]) // eslint-disable-line react-hooks/exhaustive-deps
  const open = (e: TopEntry) => {
    navigate('/')
    void studio.openTopTake(e.id)
  }
  return (
    <>
      <div className="lead flex items-center gap-1.5 mb-2 sm:mb-4 text-[13px] sm:text-base">
        The best takes sung today.
        <InfoTip>
          <div className="font-medium text-text">How to get on today’s top</div>
          <ul className="mt-1 list-disc pl-4 space-y-0.5">
            <li>Sing at least {data?.minSeconds ?? 45} seconds of a song from Lemody’s library.</li>
            <li>Sing along for at least half of the time the original singer sings in that part. Playing the song without singing doesn’t count.</li>
            <li>Score 10 or more.</li>
          </ul>
          <div className="mt-2">Your best take of each song counts, and the best 100 are listed. Tap a take to see its result and hear the singer if they shared their voice (🎤).</div>
          <div className="mt-2">Singers who aren’t signed in share one place per song: the best guest take of it.</div>
          {data && <div className="mt-2">Starts again in <b>{until(data.resetsAt)}</b> (midnight, India time).</div>}
        </InfoTip>
      </div>
      {error && <p className="card">{error}</p>}
      {!data && !error && <p className="text-sub">loading…</p>}
      {data && entries.length === 0 && (
        <div className="card">
          <div className="card-title">No takes yet today</div>
          <p>Sing a song for 45 seconds or more and yours could be the first. <a href="/" onClick={go}>Start singing</a></p>
        </div>
      )}
      {data && entries.some((e) => e.mine) && (
        <div className="mb-1.5 shrink-0"><MyPlaces entries={entries} slim onPick={(e) => show(e.id)} /></div>
      )}
      {/* the rest of the screen: as many rows as fit in it */}
      <div ref={room} className="flex-1 min-h-0 overflow-hidden">
      {entries.length > 0 && (
        // no dividing lines: each row is its own rounded highlight (on hover, and your own take),
        // so the highlight never runs into a line above or below it
        <ol className="not-prose -mx-2 sm:mx-0 flex flex-col gap-0.5 sm:gap-1" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {page.items.map((e) => {
            const t = tidyTitle(e.title ?? '', e.artist ?? '')
            return (
              <li key={e.id} id={`top-${e.id}`} style={{ margin: 0, padding: 0 }}>
                <button type="button" onClick={() => open(e)}
                  className={cx(ROW_BOX, 'group w-full text-left transition-colors hover:bg-sub-alt/70', e.mine && 'bg-sub-alt/50', flash === e.id && 'bg-main/20 ring-1 ring-inset ring-main')}>
                  <Rank n={e.rank} />
                  <Avatar e={e} />
                  <span className="flex-1 min-w-0 leading-tight">
                    <span className="flex items-center gap-1 text-[13.5px] sm:text-base text-text min-w-0">
                      <SingerName name={e.name} username={e.username} className="truncate" />
                      {e.mine && e.voicePrivate
                        ? <Lock size={11} className="text-sub shrink-0" aria-label="your voice is private: only you can listen" />
                        : e.hasVoice && <MicVocal size={12} className="text-main shrink-0" aria-label="voice shared" />}
                      {e.mine && <span className="text-main text-xs shrink-0">· you</span>}
                    </span>
                    <span className="block text-[11px] sm:text-[13px] text-sub truncate">
                      {t.title || 'a song'}{t.artist ? ` · ${t.artist}` : ''} · {formatTime(e.seconds)} · {ago(e.at)}
                      {e.toleranceCents === 25 && <span className="text-main"> · strict</span>}
                      {e.adjusted && <span title="Lemody checked this take and changed its score"> · score changed</span>}
                    </span>
                  </span>
                  <span className="text-main text-[14px] sm:text-lg tabular-nums font-medium shrink-0">{pct(e.score)}</span>
                  <Play size={12} className="text-sub group-hover:text-text shrink-0" />
                </button>
              </li>
            )
          })}
        </ol>
      )}
      </div>
      <div className="h-11 shrink-0"><Pager at={page.at} pages={page.pages} onPage={page.go} /></div>
    </>
  )
}

function Rank({ n }: { n: number }) {
  return (
    <span className={cx('w-6 sm:w-7 text-right text-[13px] sm:text-base tabular-nums shrink-0', n <= 3 ? 'text-main font-semibold' : 'text-sub')}>
      {n === 1 ? <Crown size={14} className="inline -mt-0.5" /> : n}
    </span>
  )
}

/** Who practised longest: today, or of all time (signed-in singers; the top 100). */
function PracticeBoard({ kind }: { kind: 'today' | 'all' }) {
  const { data, error } = useLoad<PracticeBoardData>(() => analyzer.leaderboard(kind))
  const entries = data?.entries ?? []
  const [room, per] = useFit()
  const page = usePaged(entries, kind, per)
  const me = entries.find((e) => e.mine)
  const jump = () => {
    if (!me) return
    page.go(Math.floor((me.rank - 1) / per))
  }
  return (
    <>
      <div className="lead flex items-center gap-1.5 mb-2 sm:mb-4 text-[13px] sm:text-base">
        {kind === 'today' ? 'Who practised longest today.' : 'Who practised longest, ever.'}
        <InfoTip>
          <div>Time spent singing in tests on Lemody, by signed-in singers. The top 100 are listed.</div>
          {kind === 'today' && data && <div className="mt-2">Today ends in <b>{until(data.resetsAt)}</b> (midnight, India time).</div>}
        </InfoTip>
      </div>
      {error && <p className="card">{error}</p>}
      {!data && !error && <p className="text-sub">loading…</p>}
      {data && entries.length === 0 && (
        <div className="card">
          <div className="card-title">No practice yet{kind === 'today' ? ' today' : ''}</div>
          <p>Sign in and finish a test, and your time shows here. <a href="/" onClick={go}>Start singing</a></p>
        </div>
      )}
      {me && (
        <button type="button" onClick={jump}
          className="not-prose mb-3 w-full flex items-center gap-2 rounded-xl border border-main/30 bg-main/10 px-3 py-2 text-left">
          <Crown size={13} className="text-main shrink-0" />
          <span className="flex-1 text-[12px] sm:text-sm text-text">You’re <b className="text-main">#{me.rank}</b>{kind === 'today' ? ' today' : ' of all time'}</span>
          <span className="text-main tabular-nums text-[13px] sm:text-sm font-medium">{practised(me.seconds)}</span>
          <ChevronRight size={14} className="text-sub shrink-0" />
        </button>
      )}
      <div ref={room} className="flex-1 min-h-0 overflow-hidden">
      {entries.length > 0 && (
        <ol className="not-prose -mx-2 sm:mx-0 flex flex-col gap-0.5 sm:gap-1" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {page.items.map((e) => (
            <li key={e.rank} id={`time-${e.rank}`} style={{ margin: 0, padding: 0 }}>
              <div className={cx(ROW_BOX, e.mine && 'bg-sub-alt/50')}>
                <Rank n={e.rank} />
                <Avatar e={e} />
                <span className="flex-1 min-w-0 leading-tight">
                  <span className="flex items-center gap-1 text-[13.5px] sm:text-base text-text min-w-0">
                    <SingerName name={e.name} username={e.username} className="truncate" />
                    {e.mine && <span className="text-main text-xs shrink-0">· you</span>}
                  </span>
                  <span className="block text-[11px] sm:text-[13px] text-sub">{e.tests} {e.tests === 1 ? 'test' : 'tests'}</span>
                </span>
                <span className="text-main text-[14px] sm:text-lg tabular-nums font-medium shrink-0">{practised(e.seconds)}</span>
              </div>
            </li>
          ))}
        </ol>
      )}
      </div>
      <div className="h-11 shrink-0"><Pager at={page.at} pages={page.pages} onPage={page.go} /></div>
    </>
  )
}

function Stat({ value, label, sub }: { value: string; label: string; sub?: string }) {
  return (
    <div className="py-2.5 sm:py-4">
      <div className="text-[9.5px] sm:text-[11px] uppercase tracking-wider text-sub">{label}</div>
      <div className="text-text text-xl sm:text-4xl font-medium tabular-nums leading-tight mt-0.5 sm:mt-1">{value}</div>
      {sub && <div className="text-[10.5px] sm:text-xs text-sub mt-0.5">{sub}</div>}
    </div>
  )
}

const num = (n: number) => n.toLocaleString('en-IN')
function hours(s: number): string {
  if (s < 3600) return `${Math.round(s / 60)} min`
  return `${(s / 3600).toFixed(s < 36000 ? 1 : 0)} h`
}

/** Lemody in numbers. */
export function StatsPage() {
  const { data, error } = useLoad<SiteStats>(analyzer.stats)
  return (
    <>
      <p className="lead">Lemody in numbers, live.</p>
      {error && <p className="card">{error}</p>}
      {/* the same grid while the numbers load (dashes), so nothing below it moves when they arrive */}
      {!error && (
        <div className="grid grid-cols-3 gap-x-4 sm:gap-x-6 border-t border-line">
          <Stat label="singers" value={data ? num(data.singers) : '–'} sub={data ? `${num(data.singersToday)} in the last 24 h` : '\u00a0'} />
          <Stat label="tests started" value={data ? num(data.testsStarted) : '–'} sub={data ? `${num(data.today.testsStarted)} today` : '\u00a0'} />
          <Stat label="tests finished" value={data ? num(data.testsFinished) : '–'} sub={data ? `${num(data.today.testsFinished)} today` : '\u00a0'} />
          <Stat label="time sung" value={data ? hours(data.secondsSung) : '–'} sub={data ? `${hours(data.today.secondsSung)} today` : '\u00a0'} />
          <Stat label="songs" value={data ? num(data.songs) : '–'} sub="in the library" />
          <Stat label="today’s top" value={data ? num(data.inTop) : '–'} sub="of 100 places" />
        </div>
      )}
      {!error && <p className="mt-4 sm:mt-6"><a href="/top" onClick={go}>See today’s top</a></p>}
    </>
  )
}

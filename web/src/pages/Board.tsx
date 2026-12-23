import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Clock, Crown, Lock, MicVocal, Play, Plus } from 'lucide-react'
import { analyzer, type PracticeBoardData, type PracticeEntry, type SiteStats, type TopBoard, type TopEntry } from '../api/analyzer'
import { useAuth } from '../auth/firebase'
import { formatTime } from '../lib/music'
import { tidyTitle } from '../lib/titles'
import { studio } from '../state/studio'
import { cx, InfoTip, Pager, usePaged } from '../components/ui'
import { levelName, levelOf, LEVELS } from '../components/levels'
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

type Singer = Pick<TopEntry, 'name' | 'photo' | 'username'>

/** A singer's picture, or what stands in for it (a guest keeps the plain Lemody tile). */
function Avatar({ e, className = 'w-8 h-8 sm:w-9 sm:h-9 text-[13px] sm:text-[15px]' }: { e: Singer; className?: string }) {
  return <SingerPhoto name={e.name} username={e.username}>{e.photo ? (
    <img src={e.photo} alt="" loading="lazy" referrerPolicy="no-referrer" className={cx('rounded-full object-cover shrink-0', className)} />
  ) : e.username ? (
    <LetterAvatar name={e.name} className={className} />
  ) : (
    <span className={cx('rounded-full bg-bg border border-line text-sub flex items-center justify-center shrink-0', className)}><MicVocal size="42%" /></span>
  )}</SingerPhoto>
}

type Board = 'top' | 'today' | 'all'
const BOARDS: { id: Board; label: string; short: string }[] = [
  { id: 'top', label: 'Today’s best takes', short: 'Best takes' },
  { id: 'today', label: 'Most practice today', short: 'Practice today' },
  { id: 'all', label: 'Most practice ever', short: 'All time' },
]
/** Rows to a page under the podium: as many as fit the screen, within these. */
const FEWEST = 5
const MOST = 12
/** A row's height with the gap under it, px (phones / bigger screens). */
const ROW = { phone: 50, wide: 50 }

/**
 * As many rows as the space left on the screen holds, so on most screens the board fits
 * without scrolling and the footer stays in sight (a small one scrolls). Give the returned
 * ref to the box that takes up that space.
 */
function useFit(): [(el: HTMLDivElement | null) => void, number] {
  const [n, setN] = useState(7)
  const watch = useRef<ResizeObserver | null>(null)
  const ref = useCallback((el: HTMLDivElement | null) => {
    watch.current?.disconnect()
    if (!el) return
    const row = () => (window.innerWidth < 640 ? ROW.phone : ROW.wide)
    const fit = () => setN(Math.max(FEWEST, Math.min(MOST, Math.floor((el.clientHeight + 2) / row()))))
    watch.current = new ResizeObserver(fit)
    watch.current.observe(el)
    fit()
  }, [])
  return [ref, n]
}
const ROOM = 'grow shrink-0 basis-0 min-h-[250px] overflow-hidden'

/** Hours and minutes of practice, short. */
function practised(s: number): string {
  const m = Math.round(s / 60)
  if (m < 60) return `${Math.max(1, m)} min`
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`
}

/** The leaderboard: today's best takes (a board for each difficulty), and who practised longest today and of all time. */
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
      <div className="not-prose shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 mb-3 sm:mb-5">
        <h1 className="m-0! text-[22px]! sm:text-[30px]!">Leaderboard</h1>
        <div className="flex gap-1 p-1 rounded-full bg-sub-alt/60" role="tablist" aria-label="boards">
          {BOARDS.map((b) => (
            <button key={b.id} type="button" role="tab" aria-selected={board === b.id} onClick={() => setBoard(b.id)}
              className={cx('flex-1 sm:flex-none rounded-full px-2 sm:px-4 py-1.5 text-[12px] sm:text-[13px] whitespace-nowrap transition-colors',
                board === b.id ? 'bg-main text-bg font-medium' : 'text-sub hover:text-text')}>
              <span className="sm:hidden">{b.short}</span><span className="hidden sm:inline">{b.label}</span>
            </button>
          ))}
        </div>
      </div>
      {board === 'top' ? <TopTakes /> : <PracticeBoard key={board} kind={board} />}
    </>
  )
}

/** When the board starts again. */
function Resets({ at }: { at?: number }) {
  if (!at) return null
  return (
    <span className="flex items-center gap-1.5 text-[11.5px] sm:text-[13px] text-sub whitespace-nowrap" title="Midnight, India time">
      <Clock size={13} /> new board in <span className="text-text tabular-nums">{until(at)}</span>
    </span>
  )
}

/** ?level=strict in the address: that board first. */
function levelAsked(): number | null {
  const name = new URLSearchParams(location.search).get('level')
  return LEVELS.find((l) => l.name === name)?.cents ?? null
}

/** Today's top: the best 100 takes of each difficulty; open one to see and hear how they sang it. */
function TopTakes() {
  const { data, error } = useLoad<TopBoard>(analyzer.top)
  // a board for each difficulty: a strict score is never ranked against an easy one
  const boards = useMemo(() => {
    const by = new Map<number, TopEntry[]>(LEVELS.map((l) => [l.cents, []]))
    for (const e of data?.entries ?? []) by.get(e.level ?? levelOf(e.toleranceCents))!.push(e)
    for (const list of by.values()) list.forEach((e, i) => { e.rank = i + 1 })
    return by
  }, [data])
  // the board opened first: the one asked for, else where you are today, else the difficulty you sing on
  const [picked, setPicked] = useState<number | null>(levelAsked)
  const mineOn = LEVELS.map((l) => l.cents).filter((c) => boards.get(c)!.some((e) => e.mine))
  const usual = levelOf(studio.snap.settings.toleranceCents)
  const level = picked ?? (mineOn.length && !mineOn.includes(usual) ? mineOn[0] : usual)
  const pick = (c: number) => {
    setPicked(c)
    history.replaceState(history.state, '', `/top?level=${levelName(c)}`)
  }
  const entries = boards.get(level)!
  const [room, per] = useFit()
  const page = usePaged(entries.slice(3), level, per)
  const [flash, setFlash] = useState<string | null>(null)
  /** open a take's board, turn to its page and light it up for a moment */
  const show = (e: TopEntry) => {
    const l = e.level ?? levelOf(e.toleranceCents)
    if (l !== level) pick(l)
    // after the board has changed (which goes back to its first page)
    setTimeout(() => page.go(Math.max(0, Math.floor((e.rank - 4) / per))), 0)
    setFlash(e.id)
    setTimeout(() => setFlash((f) => (f === e.id ? null : f)), 2600)
  }
  // opened from "#4 on today's top" (your profile, a result): straight to that row
  useEffect(() => {
    if (!data) return
    const id = takeWanted()
    const e = id && data.entries.find((x) => x.id === id)
    if (e) show(e)
  }, [data]) // eslint-disable-line react-hooks/exhaustive-deps
  const open = (e: TopEntry) => {
    navigate('/')
    void studio.openTopTake(e.id)
  }
  const sing = () => {
    studio.updateSettings({ toleranceCents: level })
    navigate('/')
  }
  const detailed = entries.some((e) => e.scores && Object.keys(e.scores).length > 0)
  return (
    <>
      <div className="not-prose shrink-0 grid grid-cols-3 gap-1.5 sm:gap-3" role="tablist" aria-label="difficulty">
        {LEVELS.map(({ cents, name, rule }, i) => {
          const list = boards.get(cents)!
          const me = list.find((e) => e.mine)
          const on = cents === level
          return (
            <button key={cents} type="button" role="tab" aria-selected={on} onClick={() => pick(cents)}
              className={cx('text-left rounded-xl sm:rounded-2xl border px-2.5 sm:px-4 py-2 sm:py-3 transition-colors',
                on ? 'border-main/60 bg-main/10' : 'border-line bg-sub-alt/50 hover:bg-sub-alt')}>
              <span className="flex items-center gap-1.5 sm:gap-2">
                <Bars n={i + 1} on={on} />
                <span className={cx('text-[13px] sm:text-[15px] font-medium capitalize', on ? 'text-text' : 'text-text/80')}>{name}</span>
                <span className="flex-1" />
                {me && <span className="rounded-full bg-main text-bg text-[10px] sm:text-[11px] font-medium tabular-nums px-1.5 sm:px-2 py-px whitespace-nowrap"><span className="hidden sm:inline">you </span>#{me.rank}</span>}
              </span>
              <span className="block mt-0.5 text-[10.5px] sm:text-[12px] text-sub truncate">
                {data ? `${list.length} ${list.length === 1 ? 'take' : 'takes'}` : '…'}<span className="hidden sm:inline"> · {rule}</span>
              </span>
            </button>
          )
        })}
      </div>
      <div className="not-prose shrink-0 flex items-center justify-between gap-3 mt-3 sm:mt-4 mb-2.5 sm:mb-3 text-[12.5px] sm:text-sm text-sub">
        <span className="flex items-center gap-1.5 min-w-0">
          <span className="truncate"><span className="sm:hidden">Only {levelName(level)} takes</span><span className="hidden sm:inline">Ranked only against other takes sung on {levelName(level)}</span></span>
          <InfoTip>
            <div className="font-medium text-text">How to get on the board</div>
            <ul className="mt-1 list-disc pl-4 space-y-0.5">
              <li>Sing at least {data?.minSeconds ?? 10} seconds of a song from Lemody’s library.</li>
              <li>Sing along: playing the song without singing doesn’t count.</li>
              <li>Any score counts. The difficulty you sing on decides your board.</li>
            </ul>
            <div className="mt-2">Your best take of each song counts, and the best 100 on each difficulty are listed. Tap a take to see its result and hear the singer if they shared their voice (🎤).</div>
            <div className="mt-2">Not signed in? You still get a place, shown as “a guest singer”.</div>
          </InfoTip>
        </span>
        <Resets at={data?.resetsAt} />
      </div>
      {error && <p className="card">{error}</p>}
      {entries.some((e) => e.mine) && <div className="mb-2.5 shrink-0"><MyPlaces entries={entries} slim onPick={show} /></div>}
      {!error && (
        <Podium loading={!data} slots={[0, 1, 2].map((i) => {
          const e = entries[i]
          if (!e) return null
          const t = tidyTitle(e.title ?? '', e.artist ?? '')
          return {
            e, key: e.id, line: t.title || 'a song', sub: t.artist || null, value: pct(e.score), foot: `sang ${formatTime(e.seconds)} · ${ago(e.at)}`,
            mark: <TakeMarks e={e} />, lit: flash === e.id, onOpen: () => open(e),
          }
        })} empty={<button type="button" onClick={sing} className="text-main hover:underline underline-offset-2">Sing on {levelName(level)}</button>} />
      )}
      {/* the rest of the screen: as many rows as fit in it */}
      <div ref={room} className={ROOM}>
        {page.items.length > 0 && (
          <>
            <ol className="not-prose flex flex-col gap-0.5" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {page.items.map((e) => {
                const t = tidyTitle(e.title ?? '', e.artist ?? '')
                return (
                  <li key={e.id} id={`top-${e.id}`} style={{ margin: 0, padding: 0 }}>
                    <button type="button" onClick={() => open(e)} aria-label={`open number ${e.rank}: ${e.name}, ${t.title || 'a song'}, ${pct(e.score)}`}
                      className={cx('h-12 w-full grid items-center gap-x-2.5 sm:gap-x-4 px-2 sm:px-3 rounded-xl text-left transition-colors hover:bg-sub-alt/70 group',
                        detailed ? 'grid-cols-[1.5rem_auto_minmax(0,1fr)_auto] md:grid-cols-[1.75rem_auto_minmax(0,1fr)_minmax(0,1.15fr)_9.5rem_4.5rem]'
                          : 'grid-cols-[1.5rem_auto_minmax(0,1fr)_auto] md:grid-cols-[1.75rem_auto_minmax(0,1fr)_minmax(0,1.3fr)_4.5rem]',
                        e.mine && 'bg-main/10', flash === e.id && 'bg-main/20 ring-1 ring-inset ring-main')}>
                      <span className="text-right text-[13px] sm:text-sm tabular-nums text-sub">{e.rank}</span>
                      <Avatar e={e} />
                      <span className="min-w-0 leading-tight">
                        <span className="flex items-center gap-1.5 text-[13.5px] sm:text-[15px] text-text min-w-0">
                          <SingerName name={e.name} username={e.username} className="truncate" />
                          <TakeMarks e={e} />
                        </span>
                        <span className="block mt-0.5 text-[11px] sm:text-[12px] text-sub truncate">
                          <span className="md:hidden">{t.title || 'a song'} · </span>{formatTime(e.seconds)} sung · {ago(e.at)}
                        </span>
                      </span>
                      <span className="hidden md:block min-w-0 leading-tight">
                        <span className="block text-[14px] text-text/90 truncate">{t.title || 'a song'}</span>
                        <span className="block mt-0.5 text-[12px] text-sub truncate">{t.artist}</span>
                      </span>
                      {detailed && <Parts scores={e.scores} />}
                      <span className="text-right text-main text-[14px] sm:text-base tabular-nums font-medium">{pct(e.score)}</span>
                    </button>
                  </li>
                )
              })}
            </ol>
          </>
        )}
      </div>
      <div className="h-11 shrink-0"><Pager at={page.at} pages={page.pages} onPage={page.go} /></div>
    </>
  )
}

/** How hard a difficulty is: one, two or three bars. */
function Bars({ n, on }: { n: number; on: boolean }) {
  return (
    <span className="shrink-0 flex items-end gap-[2px] h-3" aria-hidden>
      {[5, 8.5, 12].map((h, i) => (
        <span key={h} className={cx('w-[3px] rounded-full', i < n ? (on ? 'bg-main' : 'bg-sub') : 'bg-text/15')} style={{ height: h }} />
      ))}
    </span>
  )
}

/** Small signs after a singer's name: it's you, their voice can be heard, the score was changed. */
function TakeMarks({ e }: { e: TopEntry }) {
  return (
    <>
      {e.mine && e.voicePrivate
        ? <Lock size={11} className="text-sub shrink-0" aria-label="your voice is private: only you can listen" />
        : e.hasVoice && <MicVocal size={12} className="text-main shrink-0" aria-label="voice shared" />}
      {e.mine && <span className="text-main text-[11px] shrink-0">you</span>}
      {e.scoringMode === 'exact' && <span className="text-sub text-[11px] shrink-0" title="Sung with exact notes checked too">exact</span>}
      {e.adjusted && <span className="text-sub text-[11px] shrink-0" title="Lemody checked this take and changed its score">changed</span>}
    </>
  )
}

const PARTS = [['shape', 'melody'], ['rhythm', 'rhythm'], ['tone', 'tone']] as const

/** Where a score comes from: three of its parts, each a number over a thin bar. */
function Parts({ scores }: { scores: TopEntry['scores'] }) {
  return (
    <span className="hidden md:grid grid-cols-3 gap-2.5">
      {PARTS.map(([k, label]) => {
        const v = scores?.[k]
        return (
          <span key={k} className="block" title={v === undefined ? undefined : `${label}: ${Math.round(v * 100)}%`}>
            <span className="flex items-baseline justify-between text-[10px] text-sub leading-none">
              <span>{label}</span>
            </span>
            <span className="block mt-1 text-[12.5px] text-text tabular-nums leading-none">{v === undefined ? '–' : Math.round(v * 100)}</span>
            <span className="block mt-1 h-[3px] rounded-full bg-text/10 overflow-hidden"><span className="block h-full rounded-full bg-main/80" style={{ width: `${(v ?? 0) * 100}%` }} /></span>
          </span>
        )
      })}
    </span>
  )
}

interface Slot { e: Singer & { mine: boolean }; key: string; line: string; sub?: string | null; value: string; foot: string; mark?: ReactNode; lit?: boolean; onOpen?: () => void }
const MEDAL = ['#e9b949', '#b8c0ca', '#c98d5e']

/** The first three, first in the middle and higher; a place nobody has yet says so. */
function Podium({ slots, empty, loading }: { slots: (Slot | null)[]; empty: ReactNode; loading: boolean }) {
  return (
    <ol className="not-prose shrink-0 grid grid-cols-3 items-end gap-1.5 sm:gap-3 mb-2 sm:mb-3" style={{ listStyle: 'none', padding: 0, marginTop: 0, marginLeft: 0, marginRight: 0 }}>
      {[1, 0, 2].map((i) => {
        const s = slots[i]
        const first = i === 0
        const face = first ? 'w-14 h-14 sm:w-[72px] sm:h-[72px] text-xl sm:text-3xl' : 'w-11 h-11 sm:w-14 sm:h-14 text-base sm:text-xl'
        const box = cx('relative w-full flex flex-col items-center text-center rounded-2xl border px-1.5 sm:px-4 pb-2.5 sm:pb-3.5 min-w-0',
          first ? 'pt-3.5 sm:pt-5 border-main/40 bg-main/10' : 'pt-3 sm:pt-4 border-line bg-sub-alt/50',
          s?.lit && 'ring-1 ring-main')
        const inside = (
          <>
            <span className="relative">
              {s ? <Avatar e={s.e} className={face} /> : <span className={cx('flex items-center justify-center rounded-full border border-dashed border-sub/50 text-sub', face, loading && 'skeleton border-0')}>{!loading && <Plus size={18} />}</span>}
              <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 min-w-5 h-5 px-1 rounded-full flex items-center justify-center text-[11px] font-semibold tabular-nums text-[#17130a] ring-2 ring-bg" style={{ background: MEDAL[i] }}>
                {first ? <Crown size={12} strokeWidth={2.4} aria-label="first" /> : i + 1}
              </span>
            </span>
            {s ? (
              <>
                <span className="mt-3 max-w-full flex items-center justify-center gap-1 text-[12.5px] sm:text-[15px] font-medium text-text leading-tight">
                  <SingerName name={s.e.name} username={s.e.username} className="truncate" />{s.mark}
                </span>
                <span className="mt-0.5 block w-full truncate text-[11px] sm:text-[13px] text-sub leading-tight">{s.line}<span className="hidden sm:inline">{s.sub ? ` · ${s.sub}` : ''}</span></span>
                <span className={cx('mt-1.5 sm:mt-2 block tabular-nums font-semibold text-main leading-none', first ? 'text-[19px] sm:text-[28px]' : 'text-[15px] sm:text-[21px]')}>{s.value}</span>
                <span className="hidden sm:block mt-1.5 text-[11.5px] text-sub leading-tight">{s.foot}</span>
              </>
            ) : (
              <>
                <span className="mt-3 text-[12.5px] sm:text-[15px] text-sub leading-tight">{loading ? '\u00a0' : 'This place is open'}</span>
                <span className="mt-1.5 text-[12px] sm:text-[13px] leading-tight">{loading ? '\u00a0' : empty}</span>
              </>
            )}
          </>
        )
        return (
          <li key={s?.key ?? `open${i}`} className="min-w-0" style={{ margin: 0, padding: 0, order: [1, 0, 2].indexOf(i) }}>
            {s?.onOpen ? (
              <button type="button" onClick={s.onOpen} className={cx(box, 'group transition-colors hover:border-main/60')}>
                {inside}
                <Play size={12} className="hidden sm:block absolute top-3 right-3 text-sub group-hover:text-main" />
              </button>
            ) : <div className={box}>{inside}</div>}
          </li>
        )
      })}
    </ol>
  )
}

/** Who practised longest: today, or of all time (signed-in singers; the top 100). */
function PracticeBoard({ kind }: { kind: 'today' | 'all' }) {
  const { data, error } = useLoad<PracticeBoardData>(() => analyzer.leaderboard(kind))
  const entries = data?.entries ?? []
  const [room, per] = useFit()
  const page = usePaged(entries.slice(3), kind, per)
  const me = entries.find((e) => e.mine)
  const most = entries[0]?.seconds || 1
  const tests = (e: PracticeEntry) => `${e.tests} ${e.tests === 1 ? 'test' : 'tests'}`
  return (
    <>
      <div className="not-prose shrink-0 flex items-center justify-between gap-3 mb-2.5 sm:mb-3 text-[12.5px] sm:text-sm text-sub">
        <span className="flex items-center gap-1.5">
          {kind === 'today' ? 'Who sang longest today' : 'Who has sung longest on Lemody'}
          <InfoTip>
            <div>Time spent singing in tests on Lemody, by signed-in singers, on any difficulty. The top 100 are listed.</div>
          </InfoTip>
        </span>
        {kind === 'today' && <Resets at={data?.resetsAt} />}
      </div>
      {error && <p className="card">{error}</p>}
      {me && (
        <button type="button" onClick={() => page.go(Math.max(0, Math.floor((me.rank - 4) / per)))}
          className="not-prose shrink-0 mb-2.5 w-full flex items-center gap-2 rounded-xl border border-main/30 bg-main/10 px-3 h-9 text-left">
          <Crown size={13} className="text-main shrink-0" />
          <span className="flex-1 text-[12px] sm:text-sm text-text">You’re <b className="text-main">#{me.rank}</b>{kind === 'today' ? ' today' : ' of all time'}</span>
          <span className="text-main tabular-nums text-[13px] sm:text-sm font-medium">{practised(me.seconds)}</span>
        </button>
      )}
      {!error && (
        <Podium loading={!data} slots={[0, 1, 2].map((i) => {
          const e = entries[i]
          return e ? { e, key: `${kind}${e.rank}`, line: tests(e), value: practised(e.seconds), foot: `${practised(e.seconds / Math.max(1, e.tests))} a test`, mark: e.mine && <span className="text-main text-[11px]">you</span> } : null
        })} empty={<a href="/" onClick={go} className="text-main no-underline! hover:underline!">Start singing</a>} />
      )}
      <div ref={room} className={ROOM}>
        <ol className="not-prose flex flex-col gap-0.5" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {page.items.map((e) => (
            <li key={e.rank} id={`time-${e.rank}`} style={{ margin: 0, padding: 0 }}>
              <div className={cx('h-12 grid grid-cols-[1.5rem_auto_minmax(0,1fr)_auto] md:grid-cols-[1.75rem_auto_minmax(0,1fr)_minmax(0,1.3fr)_5rem] items-center gap-x-2.5 sm:gap-x-4 px-2 sm:px-3 rounded-xl', e.mine && 'bg-main/10')}>
                <span className="text-right text-[13px] sm:text-sm tabular-nums text-sub">{e.rank}</span>
                <Avatar e={e} />
                <span className="min-w-0 leading-tight">
                  <span className="flex items-center gap-1.5 text-[13.5px] sm:text-[15px] text-text min-w-0">
                    <SingerName name={e.name} username={e.username} className="truncate" />
                    {e.mine && <span className="text-main text-[11px] shrink-0">you</span>}
                  </span>
                  <span className="block mt-0.5 text-[11px] sm:text-[12px] text-sub truncate">{tests(e)} · {practised(e.seconds / Math.max(1, e.tests))} a test</span>
                </span>
                {/* next to the most practised: how far there is to go */}
                <span className="hidden md:block h-1.5 rounded-full bg-text/10 overflow-hidden"><span className="block h-full rounded-full bg-main/70" style={{ width: `${Math.max(2, (e.seconds / most) * 100)}%` }} /></span>
                <span className="text-right text-main text-[14px] sm:text-base tabular-nums font-medium whitespace-nowrap">{practised(e.seconds)}</span>
              </div>
            </li>
          ))}
        </ol>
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
          <Stat label="leaderboard" value={data ? num(data.inTop) : '–'} sub="takes on it now" />
        </div>
      )}
      {!error && <p className="mt-4 sm:mt-6"><a href="/top" onClick={go}>See today’s top</a></p>}
    </>
  )
}

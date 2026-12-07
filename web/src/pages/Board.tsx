import { useEffect, useState } from 'react'
import { Crown, Lock, MicVocal, Play } from 'lucide-react'
import { analyzer, type SiteStats, type TopBoard, type TopEntry } from '../api/analyzer'
import { useAuth } from '../auth/firebase'
import { formatTime } from '../lib/music'
import { tidyTitle } from '../lib/titles'
import { studio } from '../state/studio'
import { cx, InfoTip } from '../components/ui'
import { MyPlaces } from '../components/MyPlaces'
import { takeWanted } from './topPlace'
import { SingerName, SingerPhoto } from '../components/SingerName'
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
    <img src={e.photo} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-6 h-6 sm:w-7 sm:h-7 rounded-full shrink-0" />
  ) : (
    <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-sub-alt text-text text-[11px] sm:text-xs flex items-center justify-center shrink-0">{e.name.trim().charAt(0).toUpperCase() || '?'}</span>
  )}</SingerPhoto>
}

/** Today's top: the best 100, all on one page; open one to see and hear how they sang it. */
export function TopPage() {
  const { data, error } = useLoad<TopBoard>(analyzer.top)
  const [flash, setFlash] = useState<string | null>(null)
  /** bring a take's row to the middle of the screen and light it up for a moment */
  const show = (id: string) => {
    // at once, not a smooth glide: browsers drop those on a page that has only just drawn
    requestAnimationFrame(() => document.getElementById(`top-${id}`)?.scrollIntoView({ block: 'center', behavior: 'instant' }))
    setFlash(id)
    setTimeout(() => setFlash((f) => (f === id ? null : f)), 2600)
  }
  // opened from "#4 on today's top" (your profile, a result): straight to that row
  useEffect(() => {
    if (!data) return
    const id = takeWanted()
    if (id) show(id)
  }, [data])
  const open = (e: TopEntry) => {
    navigate('/')
    void studio.openTopTake(e.id)
  }
  return (
    <>
      <div className="lead flex items-center gap-1.5 mb-4">
        The best takes sung today.
        <InfoTip>
          <div>Tap a take to open its full result, and hear the singer where they shared their voice (🎤).</div>
          <div className="mt-2">
            Each singer’s best take of each song counts: at least {data?.minSeconds ?? 45} seconds of a library song, at normal speed, in the
            original key, with a score of 35 or more (50 or more on easy). The best 100 are listed.
          </div>
          <div className="mt-2">Singers who aren’t signed in share one place per song: the best guest take of it.</div>
          {data && <div className="mt-2">Starts again in <b>{until(data.resetsAt)}</b> (midnight, India time).</div>}
        </InfoTip>
      </div>
      {error && <p className="card">{error}</p>}
      {!data && !error && <p className="text-sub">loading…</p>}
      {data && data.entries.length === 0 && (
        <div className="card">
          <div className="card-title">No takes yet today</div>
          <p>Sing a song for 45 seconds or more and yours could be the first. <a href="/" onClick={go}>Start singing</a></p>
        </div>
      )}
      {data && data.entries.some((e) => e.mine) && (
        <div className="mb-3"><MyPlaces entries={data.entries} onPick={(e) => show(e.id)} /></div>
      )}
      {data && data.entries.length > 0 && (
        // no dividing lines: each row is its own rounded highlight (on hover, and your own take),
        // so the highlight never runs into a line above or below it
        <ol className="not-prose -mx-2 sm:mx-0 flex flex-col gap-1" style={{ listStyle: 'none', padding: 0 }}>
          {data.entries.map((e) => {
            const t = tidyTitle(e.title ?? '', e.artist ?? '')
            return (
              <li key={e.id} id={`top-${e.id}`} style={{ margin: 0, padding: 0 }}>
                <button type="button" onClick={() => open(e)}
                  className={cx('group w-full flex items-center gap-2 sm:gap-3 px-2 sm:px-3 py-2 sm:py-2.5 text-left rounded-xl transition-colors hover:bg-sub-alt/70', e.mine && 'bg-sub-alt/50', flash === e.id && 'bg-main/20 ring-1 ring-inset ring-main')}>
                  <span className={cx('w-5 sm:w-7 text-right text-xs sm:text-base tabular-nums shrink-0', e.rank <= 3 ? 'text-main font-semibold' : 'text-sub')}>
                    {e.rank === 1 ? <Crown size={14} className="inline -mt-0.5" /> : e.rank}
                  </span>
                  <Avatar e={e} />
                  <span className="flex-1 min-w-0 leading-tight">
                    <span className="flex items-center gap-1 text-[13px] sm:text-base text-text min-w-0">
                      <SingerName name={e.name} username={e.username} className="truncate" />
                      {e.mine && e.voicePrivate
                        ? <Lock size={11} className="text-sub shrink-0" aria-label="your voice is private: only you can listen" />
                        : e.hasVoice && <MicVocal size={12} className="text-main shrink-0" aria-label="voice shared" />}
                      {e.mine && <span className="text-main text-xs shrink-0">· you</span>}
                    </span>
                    <span className="block text-[11px] sm:text-xs text-sub truncate">
                      {t.title || 'a song'}{t.artist ? ` · ${t.artist}` : ''} · {formatTime(e.seconds)} · {ago(e.at)}
                      {e.toleranceCents === 25 && <span className="text-main"> · strict</span>}
                      {e.adjusted && <span title="Lemody checked this take and changed its score"> · score changed</span>}
                    </span>
                  </span>
                  <span className="text-main text-sm sm:text-lg tabular-nums font-medium shrink-0">{pct(e.score)}</span>
                  <Play size={12} className="text-sub group-hover:text-text shrink-0" />
                </button>
              </li>
            )
          })}
        </ol>
      )}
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

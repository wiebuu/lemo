import { Fragment, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { canPreview } from '../lib/previewVideo'
import { early } from '../lib/staleBuild'
import { ArrowDownWideNarrow, AudioLines, Check, MicVocal, HardDrive, Loader2, Play, Search, Trash2, Upload, X } from 'lucide-react'
import { ApiError, analyzer, type AnalyzerHealth, type CatalogItem, type FeaturedItem, type JobStage, type JobStatus, type SongRequest } from '../api/analyzer'
import { signedIn, signInWithGoogle } from '../auth/firebase'
import { askSignIn } from '../state/signInAsk'
import { tidyTitle } from '../lib/titles'
import { searchSongs } from '../lib/songSearch'
import { countsLine, inLanguage, languageName, languagesIn, shortCount, SORTS, sortSongs, youtubeSearch, type SortOrder, type Counted, shuffled, visitSeed } from '../lib/library'
import { setCatalog as shareCatalog, useLikes } from '../state/library'
import { cloudSongs, refreshCloudSongs } from '../state/cloud'
import { events } from '../state/events'
import { useAccentStroke } from './Brand'
import { formatTime } from '../lib/music'
import { SiteFooter } from '../pages/Footer'
import { go, navigate } from '../pages/router'
import { useVoice } from '../state/voice'
import { fitText, rangeText, songsForYou, voiceType } from '../lib/voice'
import { studio } from '../state/studio'
import { forgetRequest, noteRequested, notifications } from '../state/notifications'
import { sfx } from '../lib/sfx'
const AnalyseChoice = lazy(early(() => import('./DeviceAnalysis').then((m) => ({ default: m.AnalyseChoice }))))
const DeviceRun = lazy(early(() => import('./DeviceAnalysis').then((m) => ({ default: m.DeviceRun }))))
const TooWeak = lazy(early(() => import('./DeviceAnalysis').then((m) => ({ default: m.TooWeak }))))
import { Cover } from './Cover'
import { FeaturedShelf } from './FeaturedShelf'
import { Leaders } from './Leaders'
import { shelfLanguages, visitorHome } from '../lib/region'
import { LikeButton } from './Like'
import { Plays, PreviewButton, useLyricHits, usePreview, withLyricHits } from './SongSearch'
import { SongSearch } from './SongSearch'
import { cx, Eq, Menu, MenuItem, Pager, Tip, usePaged, usePhone } from './ui'

const STAGES: { id: JobStage; label: string }[] = [
  { id: 'fetching', label: 'get audio' },
  { id: 'preprocessing', label: 'prepare' },
  { id: 'separating', label: 'separate vocals' },
  { id: 'melody', label: 'extract melody' },
  { id: 'finishing', label: 'finish' },
]

/** Song input: YouTube link, audio upload, chart import, demo and library. */
export function LoadPanel({ onDone, inline }: { onDone: () => void; inline?: boolean }) {
  const [health, setHealth] = useState<AnalyzerHealth | null | undefined>(undefined)
  const [job, setJob] = useState<JobStatus | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [featured, setFeatured] = useState<FeaturedItem[]>([])
  const [catalog, setCatalog] = useState<CatalogItem[]>([])
  // what's still on its way: the lists, a link just sent, a song being opened
  const [listsLoading, setListsLoading] = useState(true)
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [opening, setOpening] = useState<string | null>(null)
  const [typing, setTyping] = useState(false)
  // the start page keeps search in a popup (opened from the headline, or with "/")
  const [searching, setSearching] = useState(false)
  useEffect(() => {
    if (!inline) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || t?.closest('input, textarea, [contenteditable="true"]')) return
      e.preventDefault()
      setSearching(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [inline])
  const audioInput = useRef<HTMLInputElement>(null)

  const catalogAt = useRef(0)
  // songs you asked Lemody to add, still on their way
  const [requests, setRequests] = useState<SongRequest[]>([])
  const requestsAt = useRef(0)
  const loadRequests = useCallback(async () => {
    requestsAt.current = Date.now()
    if (!signedIn()) return // a guest hasn't asked for any
    const r = await analyzer.requests().catch(() => null)
    if (!r) return
    setRequests((before) => {
      if (before.some((b) => !r.some((x) => x.songId === b.songId))) void refreshCloudSongs() // one is ready: it's in your songs now
      return r
    })
  }, [])
  const misses = useRef(0)
  const refresh = useCallback(async () => {
    let h = await analyzer.health()
    // one slow answer isn't "offline": keep what we knew until it fails twice in a row
    misses.current = h ? 0 : misses.current + 1
    if (!h && misses.current < 2) h = await analyzer.health()
    setHealth(h)
    const lists: Promise<unknown>[] = []
    if (h) {
      lists.push(analyzer.featured().then(setFeatured).catch(() => setFeatured([])))
      if (Date.now() - requestsAt.current > 30_000) void loadRequests()
      if (Date.now() - catalogAt.current > 30_000) { // every stored song: rarely changes
        catalogAt.current = Date.now()
        analyzer.catalog().then((c) => { setCatalog(c); shareCatalog(c) }).catch(() => {}).finally(() => setCatalogLoading(false))
      }
    } else setCatalogLoading(false)
    await Promise.allSettled(lists)
    setListsLoading(false)
  }, [loadRequests])

  const open = async (id: string) => {
    // listed but not analysed yet: asking for it puts it in the queue (and the singer is told when it is ready)
    if (catalog.find((c) => c.id === id)?.light) return void askLemody(`https://www.youtube.com/watch?v=${id.slice(3)}`)
    setErr(null)
    setOpening(id)
    try {
      await studio.loadAnalyzed(id)
      onDone()
    } catch (e) {
      setErr(`Couldn't open that song: ${(e as Error).message}`)
    } finally {
      setOpening(null)
    }
  }

  useEffect(() => {
    void refresh()
    const id = setInterval(() => !job && refresh(), 5000)
    return () => clearInterval(id)
  }, [refresh, job])

  // A song being prepared keeps going on the server if you leave: pick its progress up again.
  useEffect(() => {
    let id: string | null = null
    try {
      id = localStorage.getItem('lemo.job')
    } catch {
      /* blocked */
    }
    if (!id) return
    analyzer.status(id).then(
      (st) => (['done', 'failed', 'cancelled'].includes(st.stage) ? forgetJob() : setJob((j) => j ?? st)),
      () => forgetJob(),
    )
  }, [])
  useEffect(() => {
    if (job && !['done', 'failed', 'cancelled'].includes(job.stage)) rememberJob(job.id)
    else if (job) forgetJob()
  }, [job])

  // Poll the running job.
  useEffect(() => {
    if (!job || ['done', 'failed', 'cancelled'].includes(job.stage)) return
    const id = setInterval(async () => {
      try {
        const st = await analyzer.status(job.id)
        setJob(st)
        if (st.stage !== job.stage && st.stage !== 'done' && st.stage !== 'failed') sfx.play('progress-step', { volume: 0.6 })
        if (st.stage === 'done') {
          notifications.notify({
            key: `analysed:${st.id}`,
            kind: 'analysed',
            title: `“${st.title || job.title || 'Your song'}” is ready`,
            body: 'Analysed and in your songs: the melody, lyrics and music are all set to sing along.',
            songId: st.id,
          })
          await open(st.id)
        } else if (st.stage === 'failed') {
          setErr(st.error ?? 'Analysis failed')
          notifications.notify({
            kind: 'failed',
            title: `Couldn’t analyse “${st.title || job.title || 'the song'}”`,
            body: st.error ?? 'Something went wrong while analysing it. Try again, or ask Lemody to add it.',
          })
        }
      } catch (e) {
        setErr((e as Error).message)
        setJob(null)
      }
    }, 800)
    return () => clearInterval(id)
  }, [job, onDone])

  // lemo's song storage is at its limit: new songs are refused (shown as a card, not an error line)
  const [full, setFull] = useState<{ message: string; usedGb?: number; limitGb?: number } | null>(null)
  const storageFull = () => {
    const st = health?.storage
    if (!st?.full) return false
    setFull({ message: '', usedGb: (st.usedMb ?? 0) / 1024, limitGb: (st.limitMb ?? 0) / 1024 })
    return true
  }

  const start = async (p: Promise<JobStatus>) => {
    setErr(null)
    setFull(null)
    setSending(true)
    try {
      const st = await p
      if (st.stage === 'done') await open(st.id) // already stored: opens without analysing again
      else setJob(st)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'storage_full') {
        setFull({ message: e.message, usedGb: e.info?.usedGb as number, limitGb: e.info?.limitGb as number })
      } else setErr((e as Error).message)
    } finally {
      setSending(false)
    }
  }

  // a new song: analyse it on this device or on the server (the user picks)
  // a YouTube link, or the singer's own audio file
  const [choosing, setChoosing] = useState<string | File | null>(null)
  const [onDevice, setOnDevice] = useState<string | File | null>(null)
  const useServer = (u: string | File) => {
    setChoosing(null)
    setOnDevice(null)
    // when storage is full the analyzer says so (a song already stored still opens)
    void start(typeof u === 'string' ? analyzer.analyzeUrl(u) : analyzer.analyzeFile(u))
  }
  // "we'll do it for you": added by hand within a week, then it's in your songs
  const [asked, setAsked] = useState<string | null>(null)
  const askLemody = async (u: string) => {
    if (!signedIn()) return askSignIn('request') // requests are kept in an account
    setSearching(false)
    setChoosing(null)
    setOnDevice(null)
    setErr(null)
    try {
      const r = await analyzer.requestSong(u)
      if (r.state === 'ready') return void open(r.id) // it's already in Lemody
      setAsked(r.title || 'this song')
      noteRequested(r)
      void loadRequests()
    } catch (e) {
      setErr((e as Error).message)
    }
  }
    // Can this device analyse songs? Checked once, up front: one that can't (an iPhone, too
  // little memory, …) is told straight away instead of starting an upload it can't finish.
  const [device, setDevice] = useState<{ ok: boolean; phone: boolean } | null>(null)
  useEffect(() => void import('../analysis/onDevice').then((m) => m.deviceSupport()).then(setDevice, () => {}), [])
  const cantAnalyse = !!device && !device.ok && !health?.separation
  const [weak, setWeak] = useState(false)

  const serverSec = (health?.queue?.waitSec ?? 0) + (health?.analysisRate ?? 1.4) * 240 + (health?.analysisFixedSec ?? 8)

  const running = (job && !['done', 'failed', 'cancelled'].includes(job.stage)) || !!onDevice
  const stageIdx = job ? STAGES.findIndex((s) => s.id === job.stage) : -1

  const searchBox = (
    <>
      <SongSearch
        catalog={catalog}
        loading={catalogLoading}
        busy={sending}
        opening={opening}
        disabled={!!running}
        onOpen={(id) => void open(id)}
        onAsk={(u) => void askLemody(u)}
        onTyping={setTyping}
        autoFocus={inline || undefined}
        actions={
          <>
            <Tip className="flex flex-1 sm:flex-none" tip={health ? 'Upload a song from your phone or computer' : 'Needs Lemody\u2019s server'}>
              <button type="button" aria-label="upload a song" disabled={!!running || !health}
                onClick={() => (cantAnalyse ? setWeak(true) : audioInput.current?.click())}
                className="w-full sm:w-[52px] h-11 sm:h-auto shrink-0 flex items-center justify-center gap-2 rounded-xl surface text-text sm:text-sub text-[13.5px] hover:text-main hover:border-main/30 transition-all active:scale-[.97] disabled:opacity-35">
                <Upload size={16} className="text-main sm:text-inherit" /><span className="sm:hidden">Upload a song</span>
              </button>
            </Tip>
            <Tip className="flex flex-1 sm:flex-none" tip="Try the demo song">
              <button type="button" disabled={!!running}
                onClick={async () => {
                  await studio.loadDemo()
                  onDone()
                }}
                className="group w-full h-11 sm:h-auto shrink-0 flex items-center justify-center gap-2 px-3 sm:px-4 rounded-xl surface text-text text-[13.5px] hover:text-main hover:border-main/30 transition-all active:scale-[.97] disabled:opacity-35">
                <Play size={13} className="text-main fill-current" /> <span className="sm:hidden">Try the demo</span><span className="hidden sm:inline">Demo</span>
              </button>
            </Tip>
            <input ref={audioInput} type="file" accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg,.aac" hidden
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f && !storageFull()) { setErr(null); setSearching(false); setChoosing(f) } }} />
          </>
        }
      />

      {!typing && !running && !choosing && (
        <ul className="mt-3 px-1 flex flex-col gap-1.5 text-[12px] sm:text-[12.5px] text-sub leading-snug">
          {device && (cantAnalyse
            ? <li><span className="text-text/80">Adding songs</span> needs Chrome on a computer. Paste a YouTube link and we’ll add it for you.</li>
            : <li><span className="text-text/80">Want it now?</span> Download the song as MP3 and upload it. Lyrics come automatically.</li>)}
          <li><span className="text-text/80">Can’t find it?</span> Paste the song’s YouTube link and we add it within a week.</li>
        </ul>
      )}
    </>
  )

  return (
    // the start page scrolls as one (its tabs stay at the top); in the popup the lists have their own box
    <div data-home-scroller={inline || undefined} className={cx(inline ? 'flex-1 min-h-0 -mx-4 sm:-mx-10 px-4 sm:px-10 overflow-y-auto overscroll-contain' : 'w-full')}>
    <div className={cx(inline && 'min-h-full max-w-5xl mx-auto flex flex-col pt-2 sm:pt-6')}>
      {inline && <Hero songs={catalog.length} onSearch={() => setSearching(true)} />}
      {!inline && searchBox}
      {inline && searching && <SearchPopup onClose={() => setSearching(false)}>{searchBox}</SearchPopup>}

      <Suspense fallback={choosing || onDevice ? <div className="mt-4 flex justify-center"><Eq /></div> : null}>
      {choosing && !onDevice && (
        <AnalyseChoice
          name={songName(choosing)}
          health={health}
          onDevice={() => { setOnDevice(choosing); setChoosing(null) }}
          onServer={() => useServer(choosing)}
          onCancel={() => setChoosing(null)}
        />
      )}
      {onDevice && (
        <DeviceRun
          url={onDevice}
          serverSec={serverSec}
          onDone={(id) => { setOnDevice(null); void open(id) }}
          onUseServer={health?.separation ? () => useServer(onDevice) : undefined}
          onCancel={() => setOnDevice(null)}
        />
      )}
        {weak && <TooWeak phone={!!device?.phone} onClose={() => setWeak(false)} />}
      </Suspense>
      {asked && (
        <div className="fade-in mt-4 surface rounded-2xl p-4 flex items-start justify-between gap-3">
          <div className="text-[13px] text-sub leading-relaxed">
            <span className="text-text font-medium">Got it.</span> We’ll add <span className="text-text">{asked}</span> within a week —
            it’ll show up in your songs, and everyone can sing it.{' '}
            <a href="/coming" onClick={go} className="text-main underline underline-offset-2">See what’s coming</a>
          </div>
          <button type="button" onClick={() => setAsked(null)} className="text-xs text-sub hover:text-text shrink-0">close</button>
        </div>
      )}

      {job && (
        <div className="mt-6 fade-in">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-text truncate">{job.title ?? 'analysing'}</span>
            {running && (
              <button type="button" className="text-sub hover:text-error" onClick={async () => setJob(await analyzer.cancel(job.id))}>
                cancel
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {STAGES.map((st, i) => (
              <span key={st.id} className={cx('flex items-center gap-1', i < stageIdx || job.stage === 'done' ? 'text-text' : i === stageIdx ? 'text-main' : 'text-sub')}>
                {i < stageIdx || job.stage === 'done' ? <Check size={12} /> : i === stageIdx ? <Loader2 size={12} className="animate-spin" /> : null}
                {st.label}
              </span>
            ))}
          </div>
          <div className="h-1 bg-sub-alt rounded-full mt-3 overflow-hidden">
            <div className="h-full bg-main rounded-full transition-[width] duration-700 ease-out" style={{ width: `${Math.round(job.progress * 100)}%` }} />
          </div>
          <div className="flex items-baseline justify-between gap-3 text-xs mt-2">
            <span className="text-sub truncate">{job.stage === 'cancelled' ? 'cancelled' : job.stage === 'queued' && job.ahead ? `waiting — ${job.ahead} song${job.ahead > 1 ? 's' : ''} ahead` : job.message}</span>
            {running && (
              <span className="shrink-0 tabular-nums">
                {job.stage !== 'queued' && <span className="text-text font-medium">{Math.round(job.progress * 100)}%</span>}
                {job.eta != null && <span className="text-sub">{job.stage !== 'queued' && ' · '}{timeLeft(job.eta)}</span>}
              </span>
            )}
          </div>
          {running && (
            <p className="mt-2 text-[11px] text-sub">You can close Lemody: it keeps going.</p>
          )}
        </div>
      )}

      {full && <StorageFull {...full} onClose={() => setFull(null)} />}
      {err && <div className="mt-4 text-xs text-error leading-relaxed">{err}</div>}

      {(inline || !typing) && <SongList
        featured={featured}
        catalog={catalog}
        online={!!health}
        fill={inline}
        opening={opening}
        loading={listsLoading}
        onOpen={(id) => void open(id)}
        canPrepare={!!health?.separation}
        requests={requests}
        onCancelRequest={async (id) => { setRequests((r) => r.filter((x) => x.songId !== id)); forgetRequest(id); sfx.play('cancel'); await analyzer.cancelRequest(id).catch(() => {}) }}
        onPrepare={async (now) => { await analyzer.prepareFeatured(now).catch((e) => setErr((e as Error).message)); void refresh() }}
        onFetch={(id) => (catalog.some((c) => c.id === id && !c.light) ? void open(id) : void askLemody(`https://www.youtube.com/watch?v=${id.slice(3)}`))}
        onRemove={async (id) => {
          // off your list only: the song stays in Lemody for everyone
          events.emit('songRemoved', id)
          void refresh()
        }}
      />}
      {inline && <footer className="mt-auto pt-10 pb-5 flex justify-center text-sub text-[11px]"><SiteFooter /></footer>}
    </div>
    </div>
  )
}

/** Shown when someone adds a song while lemo's song storage is at its limit. */
function StorageFull({ message, usedGb, limitGb, onClose }: { message: string; usedGb?: number; limitGb?: number; onClose: () => void }) {
  const pct = usedGb && limitGb ? Math.min(100, (usedGb / limitGb) * 100) : 100
  return (
    <div role="alert" className="fade-in mt-5 surface rounded-2xl p-4 sm:p-5 relative">
      <button type="button" onClick={onClose} aria-label="close" className="absolute top-3 right-3 text-sub hover:text-text p-1">
        <X size={14} />
      </button>
      <div className="flex gap-3.5">
        <span className="shrink-0 w-10 h-10 rounded-full bg-error/12 text-error flex items-center justify-center">
          <HardDrive size={18} />
        </span>
        <div className="min-w-0 pr-5">
          <div className="text-sm font-semibold text-text">Song storage is full</div>
          <p className="mt-1 text-[13px] text-sub leading-relaxed">
            {message || `Lemody has used all ${limitGb ? `${limitGb} GB` : 'the space'} set aside for songs, so new songs can't be added right now.`}
          </p>
          <div className="mt-3 flex items-center gap-3">
            <div className="flex-1 h-1.5 rounded-full bg-sub-alt overflow-hidden">
              <div className="h-full rounded-full bg-error" style={{ width: `${pct}%` }} />
            </div>
            {usedGb !== undefined && limitGb ? (
              <span className="text-[11px] text-sub tabular-nums shrink-0">{usedGb.toFixed(1)} / {limitGb} GB</span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}

/** "about 4 min left" — rounded the way people say it. */
function timeLeft(sec: number): string {
  if (sec < 40) return 'almost done'
  if (sec < 90) return 'about a minute left'
  return `about ${Math.round(sec / 60)} min left`
}


function rememberJob(id: string) {
  try {
    localStorage.setItem('lemo.job', id)
  } catch {
    /* blocked */
  }
}
function forgetJob() {
  try {
    localStorage.removeItem('lemo.job')
  } catch {
    /* blocked */
  }
}

/** The visitor's own language (from their time zone): its shelf comes first, then english. */
const HOME = visitorHome()
/** this visit's order for the featured shelves */
const SEED = visitSeed()
/** at most this many songs on the visitor's own-language shelf, and at least this many to show it */
const LOCAL_MAX = 30
const LOCAL_MIN = 4
/** a featured song's language (the old curated groups had none written down) */
const langOf = (f: FeaturedItem) => f.lang ?? (f.group === 'garhwali' ? 'gw' : f.group === 'hindi' ? 'hi' : 'en')
/** curated groups that belong on their language's shelf (others, like an artist's own, don't) */
const SHELF_GROUPS = new Set(['garhwali', 'hindi', 'english'])
/** Explore: 16 songs to a page (two columns on a computer), the most sung first (of the language picked); the page buttons go further */
const EXPLORE_TOP = 16

/**
 * Featured songs live on the server for everyone, in short lists: garhwali,
 * hindi, english. Explore has every song, 16 to a page, the most sung first. "your songs" are the ones you added
 * (kept in your account; the songs themselves live on Lemody's server).
 */
function SongList({ featured, catalog, online, canPrepare, requests, onCancelRequest, fill, opening, loading, onOpen, onFetch, onPrepare, onRemove }: {
  featured: FeaturedItem[]
  /** songs you asked Lemody to add, still on their way */
  requests: SongRequest[]
  onCancelRequest: (id: string) => void
  /** the server analyses songs itself (featured ones can be prepared there) */
  canPrepare: boolean
  /** every stored song (Explore: most played first) */
  catalog: CatalogItem[]
  /** id of the song being opened */
  opening: string | null
  /** the lists are still on their way */
  loading: boolean
  online: boolean
  /** On the start page the list is part of the page (which scrolls); elsewhere it has a box of its own. */
  fill?: boolean
  onOpen: (id: string) => void
  /** a YouTube song of yours: opens straight away when the server has it, else it's analysed again */
  onFetch: (id: string) => void
  onPrepare: (now: boolean) => void
  onRemove: (id: string) => void
}) {
  const own = cloudSongs().map((it) => ({ ...it, full: it.title, ...tidyTitle(it.title, it.artist) }))
  const plays = new Map(catalog.map((c) => [c.id, c.plays ?? 0]))
  const byId = useMemo(() => new Map(catalog.map((c) => [c.id, c])), [catalog])
  const preview = usePreview()
  useEffect(() => () => preview.stop(), [])
  const [tab, setTab] = useState<'featured' | 'foryou' | 'explore' | 'liked' | 'mine'>('featured')
  const [find, setFind] = useState('')
  // the list search: an icon at the end of the tabs, always there; its box takes the tabs' row
  const [searching, setSearching] = useState(false)
  useEffect(() => setFind(''), [tab])
  // The tabs stay at the top while the songs scroll under them. Phones: the language chips and
  // the sort slide away behind the tabs while you scroll down (more songs in sight), and come
  // back as soon as you scroll up — never while you're searching. They keep their place in the
  // page, so hiding them never moves the songs.
  const phone = usePhone()
  const root = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const lastTop = useRef(0)
  const [toolsAway, setToolsAway] = useState(false)
  const scroller = () => root.current?.closest<HTMLElement>('[data-home-scroller]') ?? null
  const ready = !(loading && !featured.length)
  useEffect(() => {
    const el = scroller()
    if (!el) return
    const onScroll = () => {
      // the bounce past either end (phones) isn't the singer changing direction: count it as the end
      const top = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, el.scrollTop))
      const dy = top - lastTop.current
      if (Math.abs(dy) < 8) return
      lastTop.current = top
      const stuck = (root.current?.getBoundingClientRect().top ?? 0) < el.getBoundingClientRect().top - (bar.current?.offsetHeight ?? 0)
      setToolsAway(dy > 0 && stuck)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [ready])
  useEffect(() => {
    setToolsAway(false)
    // another list starts at its top, under the tabs
    const el = scroller()
    const over = el && root.current ? el.getBoundingClientRect().top - root.current.getBoundingClientRect().top : 0
    if (el && over > 0) el.scrollTop -= over
    lastTop.current = el?.scrollTop ?? 0
  }, [tab])
  const toolsHidden = phone && toolsAway && !find
  // the language chips and the sort apply to featured, explore and liked (the sort is remembered on this device)
  const [{ lang, sort }, setView] = useState(savedView)
  const pick = (v: Partial<LibraryView>) => setView((was) => { const now = { ...was, ...v }; saveView(now); return now })
  // the visitor's own language and english lead the language chips too (India: as they are)
  const langs = useMemo(() => {
    const all = languagesIn(catalog)
    if (HOME === 'india') return all
    const lead = shelfLanguages(HOME, (c) => all.some((l) => l.code === c)) // the same languages as the shelves, first
    return [...lead.flatMap((c) => all.filter((l) => l.code === c)), ...all.filter((l) => !lead.includes(l.code))]
  }, [catalog])
  const shownLang = lang && langs.some((l) => l.code === lang) ? lang : null // one with no songs (any more) isn't offered
  const { ids: likedIds } = useLikes()
  // Lemody's own order for explore: most results first, then the newest (as it always was)
  const exploreBase = useMemo(() => [...catalog].sort((a, b) => (b.plays ?? 0) - (a.plays ?? 0) || (b.addedAt ?? 0) - (a.addedAt ?? 0)), [catalog])
  const exploreAll = useMemo(() => inLanguage(exploreBase, shownLang), [exploreBase, shownLang])
  // every song, in the order picked (the most sung first by default), 16 to a page
  const exploreSorted = useMemo(() => sortSongs(exploreAll, sort), [exploreAll, sort])
  // for you: the songs that fit your voice (from the voice test), best first
  const voice = useVoice()
  const forYou = useMemo(() => (voice ? songsForYou(voice, exploreAll, shelfLanguages(HOME, () => true)) : []), [voice, exploreAll])
  const fitNotes = useMemo(() => new Map(forYou.map((s) => [s.id, fitText(s.fit)])), [forYou])
  const likedSongs = useMemo(
    () => sortSongs(inLanguage(likedIds.flatMap((id) => byId.get(id) ?? []), shownLang), sort),
    [likedIds, byId, shownLang, sort],
  )
  // featured cards carry their counts from the catalog, so they sort the same way
  const featuredShown = useMemo(
    () => sortSongs(inLanguage(featured, shownLang).map((f) => {
      const c = f.id ? byId.get(f.id) : undefined
      return c ? { ...f, views: c.views, sung: c.sung, addedAt: c.addedAt } : f
    }), sort),
    [featured, byId, shownLang, sort],
  )
  // The featured shelves: up to three languages — only what the visitor's country sings in,
  // and English (Indonesian, English, Malay in Indonesia; India: Hindi, Punjabi, English). A language chip picked: just that language's shelf.
  const songsIn = useMemo(() => {
    const n = new Map<string, number>()
    for (const c of catalog) if (c.lang) n.set(c.lang, (n.get(c.lang) ?? 0) + 1)
    for (const f of featured) n.set(langOf(f), Math.max(n.get(langOf(f)) ?? 0, 1))
    return n
  }, [catalog, featured])
  const shelfLangs = useMemo(
    () => (shownLang ? [shownLang] : shelfLanguages(HOME, (c) => (songsIn.get(c) ?? 0) >= LOCAL_MIN)),
    [shownLang, songsIn],
  )
  const shelves = useMemo(() => shelfLangs.map((code) => {
    // its featured songs first (Lemody's picks), then — when there are few — the most sung of
    // the rest (India's shelves are Lemody's picks only, as always)
    // Lemody's picks and every other song in the language, the most heard first (by YouTube
    // views): songs people know, the ones they'll actually press play on. "Lemody's order"
    // keeps the picks first.
    const picks = featuredShown.filter((f) => langOf(f) === code && (!f.group || SHELF_GROUPS.has(f.group)))
    const seen = new Set(picks.map((f) => f.id))
    const rest = catalog.filter((c) => c.lang === code && !seen.has(c.id)).map((c) => ({
      id: c.id, title: c.title, artist: c.artist ?? undefined, lang: c.lang ?? undefined,
      duration: c.duration ?? null, ready: true, stage: null, progress: 1, views: c.views, sung: c.sung, addedAt: c.addedAt,
    } as FeaturedItem & Counted))
    const items = sort === 'lemody' ? [...picks, ...sortSongs(rest, 'popular')] : sortSongs([...picks, ...rest], sort)
    // most heard (the default): the best-known songs only, in a new order each visit, so the
    // first cards aren't always the same ones and people try different songs
    const top = items.slice(0, LOCAL_MAX)
    return { id: code, label: languageName(code).toLowerCase(), items: sort === 'popular' ? shuffled(top, SEED + code.charCodeAt(0)) : top }
  }), [shelfLangs, featuredShown, catalog, sort])
  const ownLyrics = useLyricHits(tab === 'mine' ? find : '')
  const ownShown: ((typeof own)[number] & { line?: string })[] = find.trim() ? withLyricHits(searchSongs(own, find, 500), own, ownLyrics.hits) : own
  // your songs, a page at a time: songs you asked for first (not while searching), then yours
  const mineRows = [
    ...(find.trim() ? [] : requests.map((r) => ({ kind: 'request' as const, r }))),
    ...ownShown.map((it, n) => ({ kind: 'song' as const, it, n })),
  ]
  const minePage = usePaged(mineRows, [find, tab])
  // Featured stays the first tab while it loads (placeholder rows), instead of showing
  // "your songs" and then jumping to featured when it arrives.
  const featuredLoading = loading && !featured.length
  const show = tab !== 'featured' ? tab : featured.length || featuredLoading ? 'featured' : 'mine'
  // what the search looks through: your songs or liked ones on their tabs, else every song
  const findIn = show === 'mine' && own.length ? 'mine' : show === 'liked' && likedIds.length ? 'liked' : 'all'
  const findEvery = !!find.trim() && findIn === 'all' && show !== 'explore' // featured (or an empty tab): results from every song
  const findLabel = findIn === 'mine' ? 'search your songs' : `search ${findIn === 'liked' ? 'liked' : 'every'}${shownLang ? ` ${languageName(shownLang)}` : ''} song${findIn === 'liked' ? 's' : ''}`
  const hasBar = show !== 'mine' && langs.length > 0
  const closeFind = () => {
    setFind('')
    setSearching(false)
  }
  if (loading && !featured.length && !own.length) return <ListSkeleton fill={fill} />
  if (!featured.length && !own.length && !requests.length) return null
  const waiting = featured.filter((f) => !f.ready)
  const idle = waiting.length > 0 && waiting.every((f) => !f.stage || f.stage === 'failed' || f.stage === 'cancelled')

  return (
    <div ref={root} className={cx(!fill && 'mt-3 sm:mt-8')}>
      <div ref={bar} className={cx(fill && 'sticky top-0 z-10 -mx-2 px-2 pointer-events-none [&>*]:pointer-events-auto')}>
      <div className="relative z-[1] flex items-center gap-2 h-11 text-[13.5px] sm:text-[14.5px] bg-bg">
        {searching || find ? (
          <ListSearch value={find} onChange={setFind} label={findLabel} onClose={closeFind} />
        ) : (
          <>
            <div className="shelf flex-1 min-w-0 flex items-center gap-4 sm:gap-6 overflow-x-auto">
              {(featured.length > 0 || featuredLoading) && (
                <>
                  {([['featured', 'featured'], ['foryou', 'for you'], ['explore', 'explore'], ['liked', `liked${likedIds.length ? ` · ${likedIds.length}` : ''}`],
                    ['mine', `your songs${own.length + requests.length ? ` · ${own.length + requests.length}` : ''}`]] as const).map(([v, label]) => (
                    <button key={v} type="button" onClick={() => setTab(v)}
                      className={cx('relative pt-1.5 pb-2 whitespace-nowrap font-medium', show === v ? 'text-text' : 'text-sub hover:text-text')}>
                      <span className="block first-letter:uppercase">{label}</span>
                      <span className={cx('absolute left-0 right-0 bottom-0 h-[2px] rounded-full bg-grad transition-opacity', show === v ? 'opacity-100' : 'opacity-0')} />
                    </button>
                  ))}
                </>
              )}
              {!phone && <span className="flex-1 h-px bg-line" />}
            </div>
            {/* the big search bar looks through every song: this one is for your own lists */}
            {(!fill || findIn !== 'all') && (
              <Tip tip={findLabel}>
                <button type="button" onClick={() => setSearching(true)} aria-label={findLabel}
                  className="shrink-0 p-1.5 -mr-1 rounded-md text-sub hover:text-text transition-colors">
                  <Search size={16} />
                </button>
              </Tip>
            )}
          </>
        )}
      </div>
      {hasBar && (
        <div className={cx('pt-1.5 pb-2.5 bg-bg transition-[transform,opacity] duration-300 ease-out',
          toolsHidden && '-translate-y-full opacity-0 !pointer-events-none')}>
            <LibraryBar langs={langs} lang={shownLang} sort={sort} onLang={(l) => pick({ lang: l })} onSort={(o) => pick({ sort: o })} />
        </div>
      )}
      </div>
      <div className={cx('-mx-2 px-2 pt-1 [&_ol]:scroll-mt-28', !fill && 'max-h-[42vh] overflow-y-auto')}>
        {show === 'foryou' && !findEvery ? (
          voice ? (
            <>
              <button type="button" onClick={() => navigate('/voice')} className="mb-1 px-2 flex items-center gap-1.5 text-[11px] text-sub hover:text-text">
                <MicVocal size={12} className="text-main" />
                <span>for your voice: <span className="text-text">{voiceType(voice).name}</span> · {rangeText(voice.low, voice.high)} · take the test again</span>
              </button>
              <Explore songs={forYou} loading={!catalog.length} find="" lang={shownLang} sort="lemody" opening={opening} online={online} onOpen={onOpen} notes={fitNotes} />
            </>
          ) : (
            <div className="px-2 py-3 flex flex-col items-start gap-2">
              <div className="text-[14px] text-text font-medium">Songs that fit your voice</div>
              <div className="text-[12px] text-sub leading-relaxed max-w-md">A one-minute test: sing back a few notes and Lemody finds your voice type and the songs that sit best in it.</div>
              <button type="button" onClick={() => navigate('/voice')}
                className="mt-1 h-9 px-4 rounded-full bg-main text-bg text-[13px] font-medium inline-flex items-center gap-1.5 hover:opacity-90">
                <MicVocal size={14} /> Find your voice
              </button>
            </div>
          )
        ) : show === 'explore' || findEvery ? (
          <Explore songs={exploreSorted} loading={!catalog.length} find={find} lang={shownLang} sort={sort} opening={opening} online={online} onOpen={onOpen} />
        ) : show === 'liked' ? (
          likedSongs.length || find ? (
            <Explore songs={likedSongs} loading={false} find={find} lang={shownLang} sort={sort} opening={opening} online={online} onOpen={onOpen} />
          ) : (
            <div className="text-xs text-sub py-2 px-2 leading-relaxed">
              {!signedIn() ? (
                <><button type="button" onClick={() => void signInWithGoogle()} className="text-main underline underline-offset-2">sign in</button>, then tap ♥ on a song to keep it here.</>
              ) : likedIds.length && shownLang ? (
                <>no {languageName(shownLang)} songs among the ones you liked. <button type="button" onClick={() => pick({ lang: null })} className="text-main underline underline-offset-2">show all</button></>
              ) : (
                'tap ♥ on any song to keep it here — on every device you sign in on.'
              )}
            </div>
          )
        ) : show === 'featured' && featuredLoading ? (
          <SkeletonShelves />
        ) : show === 'featured' ? (
          <>
            {shelves.filter((g) => g.items.length).map((g, i) => (
              // the first shelf is where the tour starts
              <div key={g.id} data-tour={i === 0 ? 'featured' : undefined}>
                <FeaturedShelf label={g.label} items={g.items} counts={byId} opening={opening} preview={preview} onOpen={(id) => { preview.stop(); onOpen(id) }}
                  onAll={() => { preview.stop(); pick({ lang: g.id }); setTab('explore') }} />
              </div>
            ))}
            {!shelves.some((g) => g.items.length) && shownLang && (
              <div className="text-xs text-sub py-2 px-2">
                no featured {languageName(shownLang)} songs —{' '}
                <button type="button" onClick={() => setTab('explore')} className="text-main underline underline-offset-2">see the most sung in explore</button>
              </div>
            )}
            {online && canPrepare && idle && (
              <Tip tip="Prepares them one at a time in the background.">
                <button type="button" onClick={() => onPrepare(true)} className="mt-3 px-2 text-xs text-sub hover:text-main">
                  {`prepare the ${waiting.length} songs that aren\u2019t ready →`}
                </button>
              </Tip>
            )}
          </>
        ) : own.length || requests.length ? (
          <>
          <ol className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-8">
            {minePage.items.map((row) => row.kind === 'request' ? ((r) => (
              <li key={r.songId} className="group grid grid-cols-[1.4rem_auto_minmax(0,1fr)_auto_auto] items-center gap-2.5 px-2 py-1.5 rounded-xl">
                <span className="text-[11px] text-sub">··</span>
                <Cover id={r.songId} className="w-11 rounded-lg opacity-60" />
                <span className="min-w-0 truncate text-[14px] text-sub" title={r.title ?? ''}>{r.title ?? 'requested song'}</span>
                <span className="text-[11px] text-main">requested · within a week</span>
                <Tip tip="cancel this request" className="self-center flex">
                  <button type="button" aria-label="cancel this request" onClick={() => onCancelRequest(r.songId)}
                    className="flex items-center justify-center text-sub hover:text-error p-1 -m-1 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100">
                    <X size={13} />
                  </button>
                </Tip>
              </li>
            ))(row.r) : ((it, n) => (
              <Fragment key={it.id}>
              {it.line && !(n > 0 && ownShown[n - 1]?.line) && <FromLyrics />}
              <li className="track group grid grid-cols-[1.4rem_auto_minmax(0,1fr)_auto_auto] items-center gap-2.5 px-2 py-1.5 rounded-xl">
                <span className="text-[11px] text-sub tabular-nums">{String(n + 1).padStart(2, '0')}</span>
                <Cover id={it.id} className="w-11 rounded-lg" />
                <button
                  type="button"
                  disabled={!online || !!opening}
                  title={it.full}
                  className="min-w-0 text-left truncate"
                  onClick={() => (it.id.startsWith('yt-') ? onFetch(it.id) : onOpen(it.id))}
                >
                  <span className="text-[14px] font-medium text-text group-hover:text-main">{it.title}</span>
                  {it.artist && <span className="text-[11px] text-sub ml-2">{it.artist}</span>}
                  <Plays n={plays.get(it.id)} />
                  {it.line && <span className="block text-[12px] text-sub italic truncate">“{it.line}”</span>}
                </button>
                <span className="text-[11px] text-sub tabular-nums">
                  {opening === it.id ? <span className="flex items-center gap-1 text-main"><Loader2 size={11} className="animate-spin" />opening</span> : formatTime(it.duration)}
                </span>
                <Tip tip="remove from your songs (it stays in Lemody for everyone)" className="self-center flex">
                  <button
                    type="button"
                    aria-label="remove from your songs"
                    className="flex items-center justify-center text-sub hover:text-error p-1 -m-1 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    onClick={() => onRemove(it.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </Tip>
              </li>
              </Fragment>
            ))(row.it, row.n))}
            {find.trim() && !ownShown.length && <li className="px-2 py-2 text-xs text-sub">{ownLyrics.pending ? 'looking in the lyrics…' : `none of your songs match “${find.trim()}”`}</li>}
          </ol>
          <Pager at={minePage.at} pages={minePage.pages} onPage={minePage.go} />
          </>
        ) : (
          <div className="text-xs text-sub py-2 px-2">songs you open or add show up here — on every device you sign in on. nothing is stored on your phone.</div>
        )}
      </div>
    </div>
  )
}

/** Songs (already filtered and sorted), a page at a time; a search ranks by how well they match. */
function Explore({ songs: list, loading, find, lang, sort, opening, online, onOpen, notes }: {
  songs: CatalogItem[]
  /** a word per song instead of its counts (for you: how well it fits your voice) */
  notes?: Map<string, string>
  loading: boolean
  find: string
  /** the language chip that's on (for the messages) */
  lang: string | null
  sort: SortOrder
  opening: string | null
  online: boolean
  onOpen: (id: string) => void
}) {
  const preview = usePreview()
  useEffect(() => () => preview.stop(), [])
  const q = find.trim()
  // like the big search box: names first, then songs found by a line of their lyrics
  const lyrics = useLyricHits(find)
  const ranked = useMemo<(CatalogItem & { line?: string })[]>(() => (q ? withLyricHits(searchSongs(list, q, list.length), list, lyrics.hits) : list), [list, q, lyrics.hits])
  const page = usePaged(ranked, [find, lang, sort], EXPLORE_TOP)
  if (loading) return <SkeletonRows />
  if (!ranked.length && lyrics.pending) return <LyricsLooking />
  if (!ranked.length) return (
    <div className="text-xs text-sub py-2 px-2 leading-relaxed">
      {q ? <>no {lang ? `${languageName(lang)} ` : ''}song matches “{q}”. </> : <>no {lang ? `${languageName(lang)} ` : ''}songs here yet. </>}
      {q && (
        <><a href={youtubeSearch(q)} target="_blank" rel="noreferrer" className="text-main underline underline-offset-2">search on YouTube ↗</a>
          {' '}— then paste the song’s YouTube link in “search or add a song” to add it.</>
      )}
    </div>
  )
  const songs = page.items.map((c) => ({ ...c, ...tidyTitle(c.title, c.artist) }))
  return (
    <div>
      <ol className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-8">
        {songs.map((it, i) => {
          const n = page.offset + i
          return (
            <Fragment key={it.id}>
            {it.line && !songs[i - 1]?.line && <FromLyrics />}
            <li className="track group flex items-center gap-2.5 px-2 py-1.5 rounded-xl">
              <span className={cx('w-[1.4rem] shrink-0 text-[11px] tabular-nums', n < 3 && !q && sort !== 'lemody' && (it.views || it.sung) ? 'text-main font-medium' : 'text-sub')}>{String(n + 1).padStart(2, '0')}</span>
              <span className="relative shrink-0">
                <Cover id={it.id} className="w-11 rounded-lg" />
                <span className="absolute inset-0 flex items-center justify-center scale-90"><PreviewButton id={it.id} has={canPreview(it.id)} preview={preview} over /></span>
              </span>
              <button type="button" disabled={!online || !!opening} onClick={() => { preview.stop(); onOpen(it.id) }} className="flex-1 min-w-0 text-left leading-tight">
                <span className="block text-[14px] font-medium text-text group-hover:text-main truncate">{it.title}</span>
                {it.artist && <span className="block mt-0.5 text-[11.5px] text-sub truncate">{it.artist}</span>}
                {it.line && <span className="block mt-0.5 text-[12px] text-sub italic truncate">“{it.line}”</span>}
              </button>
              {notes ? <span className="shrink-0 text-[11.5px] text-main tabular-nums whitespace-nowrap">{notes.get(it.id)}</span> : <span className="shrink-0 text-[11.5px] text-sub tabular-nums whitespace-nowrap">
                {/* only the number it's sorted by: the name needs the room */}
                <span title={countsLine(it)}>{sort === 'sung' ? (it.sung ? `${shortCount(it.sung)} sung` : '') : it.views ? shortCount(it.views) : ''}</span>
              </span>}
              <LikeButton id={it.id} size={15} className="shrink-0" />
              {/* phones: the name needs the room more than the length does */}
              <span className={cx('shrink-0 text-[11.5px] text-sub tabular-nums w-9 text-right', opening !== it.id && 'hidden sm:inline')}>
                {opening === it.id ? <Loader2 size={11} className="animate-spin inline text-main" /> : it.duration ? formatTime(it.duration) : ''}
              </span>
            </li>
            </Fragment>
          )
        })}
      </ol>
      <Pager at={page.at} pages={page.pages} onPage={(p) => { preview.stop(); page.go(p) }} />
    </div>
  )
}

/** The heading above songs found by their lyrics (as in the big search box). */
function FromLyrics() {
  return <li aria-hidden className="lg:col-span-full px-2 pt-2 pb-1 text-[10px] uppercase tracking-wider text-sub">From the lyrics</li>
}

/** No name matched yet, and the lyrics are still being searched. */
function LyricsLooking() {
  return <div className="text-xs text-sub py-2 px-2 flex items-center gap-2"><Eq /> looking in the lyrics…</div>
}

type LibraryView = { lang: string | null; sort: SortOrder }
const VIEW_KEY = 'lemo.library'
/** Every visit starts on all languages (a filter left on would look like missing songs). */
function savedView(): LibraryView {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}')
    return { lang: null, sort: SORTS.some((s) => s.id === v.sort) ? v.sort : 'popular' }
  } catch {
    return { lang: null, sort: 'popular' }
  }
}
function saveView(v: LibraryView) {
  try {
    localStorage.setItem(VIEW_KEY, JSON.stringify({ sort: v.sort }))
  } catch {
    /* blocked */
  }
}

/** Language chips (only languages that have songs) and the sort. One row; the chips scroll sideways. */
function LibraryBar({ langs, lang, sort, onLang, onSort }: {
  langs: { code: string; name: string; count: number }[]
  lang: string | null
  sort: SortOrder
  onLang: (code: string | null) => void
  onSort: (o: SortOrder) => void
}) {
  const row = useRef<HTMLDivElement>(null)
  // the chip that's on stays in sight (phones scroll the row sideways)
  useEffect(() => {
    const on = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (on && row.current) row.current.scrollTo({ left: Math.max(0, on.offsetLeft - row.current.clientWidth / 2 + on.offsetWidth / 2), behavior: 'smooth' })
  }, [lang])
  const chip = (on: boolean) => cx('shrink-0 h-8 px-3.5 rounded-full text-[12.5px] whitespace-nowrap transition-colors',
    on ? 'bg-main text-bg font-medium' : 'bg-sub-alt/50 text-sub hover:text-text hover:bg-sub-alt/80')
  return (
    <div className="flex items-center gap-2 h-8">
      <div ref={row} role="group" aria-label="language" className="shelf relative flex-1 min-w-0 flex gap-1.5 overflow-x-auto -ml-0.5 pl-0.5">
        <button type="button" aria-pressed={!lang} onClick={() => onLang(null)} className={chip(!lang)}>All</button>
        {langs.map((l) => (
          <button key={l.code} type="button" aria-pressed={lang === l.code} onClick={() => onLang(lang === l.code ? null : l.code)} className={chip(lang === l.code)}>
            {l.name}
          </button>
        ))}
      </div>
      <Menu tip="Sort songs" buttonClassName="shrink-0 flex items-center gap-1 text-[12.5px] whitespace-nowrap"
        button={<><ArrowDownWideNarrow size={13} /><span className="inline-block first-letter:uppercase">{SORTS.find((s) => s.id === sort)?.short}</span></>}>
        {(close) => SORTS.map((o) => (
          <MenuItem key={o.id} icon={<Check size={13} className={cx(sort !== o.id && 'opacity-0')} />} label={o.label} active={sort === o.id}
            tip={o.id === 'popular' ? 'Most plays on YouTube (counted once a week)' : o.id === 'sung' ? 'Most tests started on Lemody' : 'As Lemody lists them'}
            onClick={() => { onSort(o.id); close() }} />
        ))}
      </Menu>
    </div>
  )
}

function SkeletonRows() {
  return (
    <div aria-label="loading songs" className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-3 pt-1">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-2 py-1">
          <span className="h-2.5 w-4 rounded skeleton" />
          <span className="h-3 rounded skeleton" style={{ width: `${70 - (i % 4) * 11}%` }} />
        </div>
      ))}
    </div>
  )
}

/** Placeholder shelves: the shape of the featured ones, so nothing moves when they arrive. */
function SkeletonShelves() {
  return (
    <div aria-label="loading songs" className="overflow-hidden">
      {[0, 1].map((n) => (
        <div key={n} className="mb-3 sm:mb-5">
          <span className="block h-4 w-20 rounded skeleton mb-2.5" />
          <div className="flex gap-2.5 sm:gap-4">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="shrink-0 w-[7.75rem] sm:w-[9.5rem]">
                <span className="block aspect-square rounded-xl skeleton" />
                <span className="block mt-2 h-3 w-4/5 rounded skeleton" />
                <span className="block mt-1.5 mb-4 h-2.5 w-1/2 rounded skeleton" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** The same while the lists' own tabs load (on the start page, over the shelves). */
function ListSkeleton({ fill }: { fill?: boolean }) {
  return (
    <div className={cx(!fill && 'mt-3 sm:mt-8')}>
      <div className="flex items-center gap-5 mb-1.5 h-11">
        <span className="h-3 w-16 rounded skeleton" />
        <span className="h-3 w-20 rounded skeleton" />
        <span className="flex-1 h-px bg-line" />
      </div>
      {fill && <div className="flex gap-1.5 mb-3.5 h-8 overflow-hidden">{Array.from({ length: 7 }, (_, i) => <span key={i} className="h-8 w-16 rounded-full skeleton shrink-0" />)}</div>}
      <SkeletonShelves />
    </div>
  )
}

/**
 * The start screen's headline, under a staff with a melody drifting across it, and the search
 * bar (it opens the search popup). Computers: who leads the leaderboard today, beside it.
 */
function Hero({ songs, onSearch }: { songs: number; onSearch: () => void }) {
  const [defs, paint] = useAccentStroke()
  const many = songs >= 100 ? `${(Math.floor(songs / 100) * 100).toLocaleString('en')} ` : ''
  return (
    <div className="hero mb-3 sm:mb-7 shrink-0 fade-in lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-14 lg:items-center">
      <div className="min-w-0">
        <svg viewBox="0 0 640 46" className="hero-staff w-full h-6 mb-3 sm:h-9 sm:mb-4" aria-hidden preserveAspectRatio="none">
          {[0, 1, 2, 3, 4].map((i) => (
            <line key={i} x1="0" x2="640" y1={5 + i * 9} y2={5 + i * 9} stroke="var(--text)" strokeOpacity=".07" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          {defs}
          <path d="M0 34 C60 34 70 16 120 16 S190 38 250 30 S330 8 390 12 S470 34 520 22 S600 10 640 14"
            fill="none" stroke={paint} strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <h1 className="hero-title text-[28px] sm:text-[46px] leading-[1.05] font-semibold text-text tracking-[-0.035em]">
          What are we <span className="accent-text">singing</span> today?
        </h1>
        <button type="button" onClick={onSearch} aria-label="search songs, upload one or paste a YouTube link"
          className="group mt-3.5 sm:mt-5 w-full h-12 sm:h-[54px] flex items-center gap-3 rounded-2xl surface pl-4 pr-2 text-left text-[14px] sm:text-[15px] text-sub hover:border-main/50 transition-colors">
          <Search size={18} className="text-main shrink-0" />
          <span className="flex-1 min-w-0 truncate group-hover:text-text transition-colors">Search {many}songs or paste a YouTube link</span>
          <kbd className="hidden [@media(pointer:fine)]:flex w-8 h-8 items-center justify-center rounded-lg border border-line text-[12px] text-sub font-sans">/</kbd>
        </button>
        <div className="hidden sm:flex mt-3 flex-wrap items-center gap-x-6 gap-y-0.5">
          {/* new to singing: the course is one tap away (phones: both are in the tab bar) */}
          <a href="/practice" onClick={go} className="flex items-center gap-1.5 py-1 text-sm text-sub hover:text-text transition-colors">
            <AudioLines size={15} className="text-main" />
            <span>Learn to sing in tune</span>
          </a>
          {/* the voice test: your voice type and the songs that fit it */}
          <a href="/voice" onClick={go} className="flex items-center gap-1.5 py-1 text-sm text-sub hover:text-text transition-colors">
            <MicVocal size={15} className="text-main" />
            <span>Songs for your voice</span>
          </a>
        </div>
      </div>
      <Leaders className="hidden lg:block" />
    </div>
  )
}

/**
 * Search, upload and links in a popup over the start page. It hangs from the top, so a
 * phone's keyboard never covers the box, and it's no taller than what the keyboard leaves.
 */
function SearchPopup({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const [room, setRoom] = useState<number | null>(null)
  useEffect(() => {
    // Esc clears what's typed first, then closes
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLInputElement | null
      if (e.key === 'Escape' && !(t?.tagName === 'INPUT' && t.value)) onClose()
    }
    window.addEventListener('keydown', onKey)
    const vv = window.visualViewport
    const fit = () => vv && setRoom(vv.height)
    fit()
    vv?.addEventListener('resize', fit)
    const body = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      vv?.removeEventListener('resize', fit)
      document.body.style.overflow = body
    }
  }, [onClose])
  return (
    <div data-page-dialog className="overlay-in fixed inset-0 z-[80] bg-black/55 backdrop-blur-[2px] flex items-start justify-center px-3 sm:px-6 pt-[max(12px,env(safe-area-inset-top))] sm:pt-[12vh]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal aria-label="search songs"
        style={room ? { maxHeight: `calc(${room}px - max(24px, env(safe-area-inset-top) + 12px))` } : undefined}
        className="modal-in modal-card w-full sm:max-w-2xl max-h-[calc(100dvh-24px)] sm:max-h-[76vh] overflow-y-auto overscroll-contain rounded-2xl shadow-2xl p-3 sm:p-4">
        <div className="flex items-center justify-between mb-2.5 px-1">
          <h2 className="text-[17px] font-semibold tracking-tight text-text">Find a song</h2>
          <button type="button" onClick={onClose} aria-label="close" className="w-9 h-9 -mr-1.5 rounded-full text-sub hover:text-text hover:bg-sub-alt flex items-center justify-center"><X size={17} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** The small search above Explore and your songs. */
function ListSearch({ value, onChange, label, onClose }: { value: string; onChange: (v: string) => void; label: string; onClose: () => void }) {
  return (
    <div className="relative flex-1 min-w-0 sm:max-w-sm fade-in">
      <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-sub pointer-events-none" />
      <input autoFocus value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && onClose()}
        placeholder={label} aria-label={label}
        className="w-full h-8 rounded-lg bg-sub-alt/50 focus:bg-sub-alt/80 pl-8 pr-8 text-[16px] sm:text-[13px] text-text placeholder:text-sub outline-none transition-colors" />
      <button type="button" onClick={onClose} aria-label="close search" className="absolute right-1 top-1/2 -translate-y-1/2 p-1.5 text-sub hover:text-text">
        <X size={12} />
      </button>
    </div>
  )
}

/** What to call a picked song before it's analysed: the file's name, or its YouTube link. */
export function songName(src: string | File): string {
  return typeof src === 'string' ? src : src.name.replace(/\.[^.]+$/, '')
}

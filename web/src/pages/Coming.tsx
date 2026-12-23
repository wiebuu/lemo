import { signedIn } from '../auth/firebase'
import { askSignIn } from '../state/signInAsk'
import { Fragment, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { early } from '../lib/staleBuild'
import { ExternalLink, Link2, Play, Plus, Upload, X } from 'lucide-react'
import { analyzer, type RequestBoard } from '../api/analyzer'
import { useAuth } from '../auth/firebase'
import { songLink, YOUTUBE_ONLY } from '../lib/songLinks'
import { tidyTitle } from '../lib/titles'
import { studio } from '../state/studio'
import { Cover } from '../components/Cover'
import { InfoTip, Pager, usePaged } from '../components/ui'
import { SingerName } from '../components/SingerName'
import { navigate } from './router'
import { noteRequested, notifications } from '../state/notifications'

const DeviceRun = lazy(early(() => import('../components/DeviceAnalysis').then((m) => ({ default: m.DeviceRun }))))

function ago(at: number): string {
  const s = Math.max(0, Date.now() / 1000 - at)
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  const d = Math.floor(s / 86400)
  return d === 1 ? 'yesterday' : `${d} days ago`
}

/** The shape of the list while it loads. */
function RowsLoading() {
  return (
    <div aria-label="loading" className="not-prose mt-6">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-2.5 border-b border-line">
          <span className="w-12 sm:w-14 aspect-square rounded-lg skeleton shrink-0" />
          <span className="flex-1"><span className="block h-3.5 w-2/5 rounded skeleton" /><span className="block mt-2 h-2.5 w-1/4 rounded skeleton" /></span>
        </div>
      ))}
    </div>
  )
}

/** Who asked: the first two by name (each opening their profile), then "and 3 others". */
function Who({ names, usernames }: { names: string[]; usernames?: (string | null)[] }) {
  const people = names.map((n, i) => ({ name: n.trim().split(/\s+/)[0] || 'a singer', username: usernames?.[i] ?? null }))
  const shown = people.length <= 2 ? people : people.slice(0, 2)
  const rest = people.length - shown.length
  return (
    <>
      {shown.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && (rest ? ', ' : ' and ')}
          <SingerName name={p.name} username={p.username} />
        </Fragment>
      ))}
      {rest > 0 && ` and ${rest} ${rest === 1 ? 'other' : 'others'}`}
    </>
  )
}

/** Old requests can be from other sites; new ones are YouTube only. */
function site(url: string): string {
  if (songLink(url)?.kind === 'youtube') return 'YouTube'
  try {
    return new URL(url).hostname.replace(/^www\.|^open\./, '')
  } catch {
    return 'a link'
  }
}

/**
 * Coming soon: every song people asked Lemody to add, who asked and when — and the ones
 * added this week. Anyone whose device can analyse songs can add one for everyone now,
 * from their own copy of the song.
 */
export function ComingPage() {
  const auth = useAuth()
  const [board, setBoard] = useState<RequestBoard | null>(null)
  const waiting = usePaged(board?.pending ?? [])
  const added = usePaged(board?.added ?? [])
  const [err, setErr] = useState<string | null>(null)
  const [device, setDevice] = useState<{ ok: boolean; why?: string } | null>(null)
  const [running, setRunning] = useState<{ songId: string; src: string | File } | null>(null)
  const [thanks, setThanks] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const pick = useRef<HTMLInputElement>(null)
  const picking = useRef<string | null>(null)

  const load = useCallback(() => analyzer.allRequests().then(setBoard, (e: Error) => setErr(e.message)), [])
  const known = auth.status !== 'loading' // signed in or a guest: anyone can see what's coming
  useEffect(() => {
    if (known) void load()
  }, [known, load])
  useEffect(() => void import('../analysis/onDevice').then((m) => m.deviceSupport()).then(setDevice, () => {}), [])

  const done = async (songId: string, title: string, target: string) => {
    setRunning(null)
    try {
      await analyzer.fulfilRequest(songId, target)
      setThanks(title)
      notifications.notify({
        key: `helped:${songId}`,
        kind: 'helped',
        title: `Thank you! “${title}” is in Lemody`,
        body: 'You analysed it for everyone — it’s in the song list of everyone who asked for it.',
        songId: target || songId,
      })
    } catch (e) {
      setErr((e as Error).message)
    }
    void load()
  }

  return (
    <>
      <div className="lead flex items-center gap-1.5 mb-4">
        Songs people asked Lemody to add.
        <InfoTip>
          <div>They’re added within a week, or right now if you help.</div>
          <div className="mt-2">
            Got a good laptop or computer? Analyse your own copy of the song on it and it’s added for everyone who asked.
          </div>
        </InfoTip>
      </div>
      <button type="button" onClick={() => (signedIn() ? setAsking(true) : askSignIn('request'))}
        className="not-prose mb-2 rounded-full bg-main text-bg text-[14px] font-medium px-5 h-10 inline-flex items-center gap-1.5 active:scale-[.98] transition-transform">
        <Plus size={16} /> Ask for a song
      </button>
      {asking && <AskDialog onClose={() => setAsking(false)} onAsked={() => void load()} />}
      {err && <p className="card">{err}</p>}
      {thanks && (
        <div className="card">
          <div className="card-title">Thank you! 🎉</div>
          <p><b>{thanks}</b> is in Lemody now, and in the song list of everyone who asked for it.</p>
        </div>
      )}
      {!board && !err && <RowsLoading />}

      <input ref={pick} type="file" accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg,.aac" hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f && picking.current) setRunning({ songId: picking.current, src: f })
        }} />

      {board && (
        <>
          <h2>Waiting · {board.pending.length}</h2>
          {board.pending.length === 0 && (
            <p>Nothing waiting — every song asked for is in. <a href="#ask" onClick={(e) => { e.preventDefault(); setAsking(true) }}>Ask for one</a>.</p>
          )}
          <ul className="not-prose border-t border-line" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {waiting.items.map((r) => {
              const t = tidyTitle(r.title ?? '', r.artist ?? '')
              const here = running?.songId === r.songId
              return (
                <li key={r.songId} className="border-b border-line py-2.5" style={{ margin: 0, padding: undefined }}>
                  <div className="flex items-center gap-3">
                    <Cover id={r.songId} className="w-12 sm:w-14 shrink-0 rounded-lg" />
                    <span className="flex-1 min-w-0 leading-snug">
                      <span className="block text-text font-medium truncate text-[14px] sm:text-[15px]">{t.title || site(r.url)}</span>
                      {t.artist && <span className="block text-sub truncate text-[12px] sm:text-[13px]">{t.artist}</span>}
                      <span className="block mt-0.5 text-[11.5px] sm:text-xs text-sub truncate">
                        asked by <Who names={r.names} usernames={r.usernames} />{r.mine && <span className="text-main"> (you)</span>} · {ago(r.firstAt)} · {' '}
                        <a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5">{site(r.url)} <ExternalLink size={10} /></a>
                      </span>
                    </span>
                    {device?.ok && !here && (
                      <button type="button" disabled={!!running}
                        onClick={() => {
                          setThanks(null)
                          picking.current = r.songId
                          pick.current?.click()
                        }}
                        title="Add it for everyone now, from your own copy of the song"
                        className="shrink-0 rounded-full text-[12px] font-medium px-3 h-8 flex items-center gap-1.5 disabled:opacity-40 bg-main/15 text-main hover:bg-main/25">
                        <Upload size={13} /> Upload it
                      </button>
                    )}
                  </div>
                  {here && running && (
                    <Suspense fallback={<p className="text-sub text-xs mt-2">starting…</p>}>
                      <DeviceRun url={running.src} serverSec={300}
                        onDone={(id) => void done(r.songId, t.title || 'The song', id)}
                        onCancel={() => setRunning(null)} />
                    </Suspense>
                  )}
                </li>
              )
            })}
          </ul>
          <Pager at={waiting.at} pages={waiting.pages} onPage={waiting.go} />

          {board.added.length > 0 && (
            <>
              <h2>Added this week · {board.added.length}</h2>
              <ul className="not-prose border-t border-line" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                {added.items.map((r) => {
                  const t = tidyTitle(r.title ?? '', r.artist ?? '')
                  return (
                    <li key={r.songId} className="border-b border-line py-2.5 flex items-center gap-3" style={{ margin: 0 }}>
                      <Cover id={r.target ?? r.songId} className="w-12 sm:w-14 shrink-0 rounded-lg" />
                      <span className="flex-1 min-w-0 leading-snug">
                        <span className="block text-text font-medium truncate text-[14px] sm:text-[15px]">{t.title || 'A song'}</span>
                        {t.artist && <span className="block text-sub truncate text-[12px] sm:text-[13px]">{t.artist}</span>}
                        <span className="block mt-0.5 text-[11.5px] sm:text-xs text-sub truncate">
                          asked by <Who names={r.names} usernames={r.usernames} /> · added {ago(r.doneAt)}
                          {r.helper && <> by <Who names={[r.helper]} usernames={[r.helperUsername ?? null]} /> 💛</>}
                        </span>
                      </span>
                      {r.target && (
                        <button type="button" onClick={() => { navigate('/'); void studio.loadAnalyzed(r.target!) }}
                          className="shrink-0 rounded-full surface text-text text-[13px] font-medium px-3.5 h-8 flex items-center gap-1.5 hover:border-main/40">
                          <Play size={12} className="text-main fill-current" /> Sing
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
              <Pager at={added.at} pages={added.pages} onPage={added.go} />
            </>
          )}
        </>
      )}
    </>
  )
}

/** Paste a song's YouTube link: it joins the list, and it's in your songs once added. */
export function AskDialog({ onClose, onAsked }: { onClose: () => void; onAsked: () => void }) {
  const [url, setUrl] = useState('')
  const [state, setState] = useState<{ kind: 'idle' | 'sending' } | { kind: 'done'; title: string } | { kind: 'ready'; id: string } | { kind: 'error'; message: string }>({ kind: 'idle' })
  const input = useRef<HTMLInputElement>(null)
  // phones: the sheet rides on top of the keyboard (the page itself doesn't shrink for it)
  const [keyboard, setKeyboard] = useState(0)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const fit = () => setKeyboard(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)))
    fit()
    vv.addEventListener('resize', fit)
    vv.addEventListener('scroll', fit)
    return () => {
      vv.removeEventListener('resize', fit)
      vv.removeEventListener('scroll', fit)
    }
  }, [])
  useEffect(() => {
    input.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const link = songLink(url)
  const send = async () => {
    if (link?.kind !== 'youtube') return setState({ kind: 'error', message: YOUTUBE_ONLY })
    setState({ kind: 'sending' })
    try {
      const r = await analyzer.requestSong(url.trim())
      if (r.state === 'ready') setState({ kind: 'ready', id: r.id })
      else {
        setState({ kind: 'done', title: r.title || 'the song' })
        noteRequested(r)
        onAsked()
      }
    } catch (e) {
      setState({ kind: 'error', message: (e as Error).message })
    }
  }
  return (
    <div data-page-dialog className="overlay-in fixed inset-0 z-[80] bg-black/55 flex items-end sm:items-center justify-center sm:p-6"
      style={keyboard ? { paddingBottom: keyboard } : undefined}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal aria-labelledby="ask-title"
        className="not-prose modal-in sheet-in modal-card w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-3">
          <h3 id="ask-title" className="text-text text-base font-semibold tracking-tight">Ask for a song</h3>
          <button type="button" onClick={onClose} aria-label="close" className="w-8 h-8 rounded-full text-sub hover:text-text flex items-center justify-center"><X size={16} /></button>
        </div>
        {state.kind === 'done' ? (
          <>
            <p className="mt-2 text-[13px] text-sub leading-relaxed">
              <span className="text-text font-medium">Got it.</span> <span className="text-text">{state.title}</span> is on the list. It’s added within a week —
              then it’s in your songs, and everyone can sing it.
            </p>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => { setUrl(''); setState({ kind: 'idle' }) }} className="flex-1 h-10 rounded-full surface text-text text-[13px]">Ask for another</button>
              <button type="button" onClick={onClose} className="flex-1 h-10 rounded-full bg-main text-bg text-[13px] font-medium">Done</button>
            </div>
          </>
        ) : state.kind === 'ready' ? (
          <>
            <p className="mt-2 text-[13px] text-sub leading-relaxed"><span className="text-text font-medium">Good news:</span> this song is already in Lemody.</p>
            <button type="button" onClick={() => { onClose(); navigate('/'); void studio.loadAnalyzed(state.id) }}
              className="mt-4 w-full h-10 rounded-full bg-main text-bg text-[13px] font-medium flex items-center justify-center gap-1.5">
              <Play size={12} className="fill-current" /> Sing it now
            </button>
          </>
        ) : (
          <>
            <p className="mt-1 text-[12.5px] text-sub leading-relaxed">Paste the song’s YouTube link (from the share button on YouTube).</p>
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void send() }}>
              <span className="flex-1 min-w-0 flex items-center gap-2 rounded-xl surface px-3">
                <Link2 size={15} className="text-sub shrink-0" />
                <input ref={input} value={url} onChange={(e) => { setUrl(e.target.value); if (state.kind === 'error') setState({ kind: 'idle' }) }}
                  inputMode="url" autoComplete="off" spellCheck={false} placeholder="https://youtu.be/…"
                  className="flex-1 min-w-0 h-11 bg-transparent text-[14px] text-text outline-none placeholder:text-sub/70" />
              </span>
              <button type="submit" disabled={!url.trim() || state.kind === 'sending'}
                className="shrink-0 h-11 px-4 rounded-xl bg-main text-bg text-[13px] font-medium disabled:opacity-40">
                {state.kind === 'sending' ? 'Sending…' : 'Send'}
              </button>
            </form>
            {link?.kind === 'other' && state.kind !== 'error' && <p role="alert" className="mt-2 text-[12px] text-error">{YOUTUBE_ONLY}</p>}
            {state.kind === 'error' && <p role="alert" className="mt-2 text-[12px] text-error">{state.message}</p>}
          </>
        )}
      </div>
    </div>
  )
}

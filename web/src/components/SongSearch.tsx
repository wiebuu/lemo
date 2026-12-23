import { useEffect, useMemo, useState } from 'react'
import { Cover } from './Cover'
import { canPreview, playPreview, stopPreview, usePreviewState } from '../lib/previewVideo'
import { ArrowRight, Link2, Loader2, Pause, Play, Search, X } from 'lucide-react'
import { analyzer, type CatalogItem, type LinkSong } from '../api/analyzer'
import { formatTime } from '../lib/music'
import { searchSongs } from '../lib/songSearch'
import { tidyTitle } from '../lib/titles'
import { songLink, YOUTUBE_ONLY } from '../lib/songLinks'
import { youtubeSearch } from '../lib/library'
import { cx, Tip, usePhone } from './ui'

/**
 * The start box: type a song or a singer to find it among the songs Lemody already
 * has (they open straight away, ▶ plays 10 seconds first) — or paste a YouTube link:
 * a song that's already here opens, another one can be sent to Lemody to add. Any other
 * link is turned away. A few words from the lyrics find the song too, spelled any way
 * ("From the lyrics").
 */
/**
 * Songs whose lyrics contain what's typed (two words or more, spelled any way): asked of
 * the server once typing pauses. The same lookup behind every search box.
 */
export function useLyricHits(query: string) {
  const [sung, setSung] = useState<{ q: string; hits: { id: string; line: string }[] } | null>(null)
  const q = query.trim().split(/\s+/).length >= 2 ? query.trim() : ''
  useEffect(() => {
    if (!q) return
    let gone = false
    const t = setTimeout(() => {
      analyzer.searchLyrics(q).then((hits) => !gone && setSung({ q, hits }), () => !gone && setSung({ q, hits: [] }))
    }, 300)
    return () => { gone = true; clearTimeout(t) }
  }, [q])
  return { hits: q && sung?.q === q ? sung.hits : [], pending: !!q && sung?.q !== q }
}

/** Name matches first, then songs found by their lyrics (each with the line that matched). */
export function withLyricHits<T extends { id: string }>(named: T[], pool: T[], hits: { id: string; line: string }[]): (T & { line?: string })[] {
  const have = new Set(named.map((s) => s.id))
  const byId = new Map(pool.map((s) => [s.id, s]))
  const extra = hits.flatMap((h) => {
    const it = byId.get(h.id)
    if (!it || have.has(h.id)) return []
    have.add(h.id)
    return [{ ...it, line: h.line }]
  })
  return [...named, ...extra]
}

export function SongSearch({ catalog, loading, busy, opening, disabled, onOpen, onAsk, onTyping, actions, autoFocus }: {
  catalog: CatalogItem[]
  /** the song list is still on its way */
  loading: boolean
  /** a link was sent and the analyzer hasn't answered yet */
  busy: boolean
  /** id of the song being opened */
  opening: string | null
  disabled: boolean
  onOpen: (id: string) => void
  /** a YouTube link to a song that isn't here yet: Lemody adds it by hand */
  onAsk: (url: string) => void
  /** something is typed: the results take the song list's place */
  onTyping?: (typing: boolean) => void
  /** buttons beside the box (upload, try the demo) */
  actions?: React.ReactNode
  /** focus the box even on a phone (it was opened on purpose) */
  autoFocus?: boolean
}) {
  const phone = usePhone()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const preview = usePreview()
  const link = songLink(q)
  const vid = link?.kind === 'youtube' ? link.videoId : null
  const byId = vid ? catalog.find((c) => c.id === `yt-${vid}`) : undefined
  // a YouTube link to a song that isn't stored under that video: is it one we already have?
  // Songs with the same name are only suggested (they may be a cover or another version).
  const askable = link?.kind === 'youtube' && !byId
  const [matched, setMatched] = useState<{ url: string; song: LinkSong | null; similar: LinkSong[] } | null>(null)
  useEffect(() => {
    if (!askable || !link) return
    const url = link.url
    let gone = false
    const t = setTimeout(() => {
      analyzer.matchLink(url).then(
        (r) => !gone && setMatched({ url, song: r.song, similar: r.similar ?? [] }),
        () => !gone && setMatched({ url, song: null, similar: [] }),
      )
    }, 250)
    return () => { gone = true; clearTimeout(t) }
  }, [askable, link?.url]) // eslint-disable-line react-hooks/exhaustive-deps
  const checked = matched && link && matched.url === link.url ? matched : null
  const known = byId ?? (checked?.song ? { id: checked.song.id, title: checked.song.title } : undefined)
  const checking = askable && !checked
  const missing = askable && !!checked && !checked.song
  const similar = missing && checked ? checked.similar : []
  const named = useMemo(() => (link ? [] : searchSongs(catalog, q)), [catalog, q, link])
  const { hits: lyricHits, pending: lyricsPending } = useLyricHits(link ? '' : q)
  const found = useMemo(() => {
    const ids = new Set(named.map((s) => s.id))
    const fromLyrics = lyricHits.flatMap((h) => {
      const it = catalog.find((c) => c.id === h.id)
      if (!it || ids.has(it.id)) return []
      const t = tidyTitle(it.title, it.artist)
      return [{ ...it, shownTitle: t.title, shownArtist: t.artist, line: h.line }]
    }).slice(0, 5)
    return [...named, ...fromLyrics] as (typeof named[number] & { line?: string })[]
  }, [named, lyricHits, catalog])
  useEffect(() => setSel(0), [q])
  useEffect(() => () => preview.stop(), [])

  const typed = q.trim().length > 0
  useEffect(() => onTyping?.(typed), [typed, onTyping])
  const submit = () => {
    if (link) {
      preview.stop()
      if (known) return onOpen(known.id)
      if (link.kind === 'other') return // the alert under the box says why
      return onAsk(link.url)
    }
    const pick = found[sel]
    if (pick) {
      preview.stop()
      onOpen(pick.id)
    }
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row items-stretch gap-2">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        className="relative sm:flex-1 min-w-0 rounded-xl surface focus-within:border-main/50 transition-colors"
      >
        {link ? (
          <Link2 size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-main pointer-events-none" />
        ) : (
          <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-sub pointer-events-none" />
        )}
        <input
          autoFocus={autoFocus ?? !phone} // phones: the keyboard would cover the page
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, found.length - 1)) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)) }
            else if (e.key === 'Escape') setQ('')
          }}
          disabled={disabled}
          placeholder={phone ? 'Song, singer or YouTube link' : 'Search a song or singer, or paste a YouTube link'}
          aria-label="search songs or paste a link"
          className={cx('w-full bg-transparent rounded-xl pl-11 py-3 sm:py-3.5 text-[16px] sm:text-[15px] text-text placeholder:text-sub outline-none', link ? 'pr-28' : typed ? 'pr-9' : 'pr-3')}
        />
        <span className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {loading && typed && !link && <Loader2 size={15} className="animate-spin text-sub mr-2" aria-label="loading songs" />}
          {typed && !busy && (
            <button type="button" onClick={() => setQ('')} aria-label="clear" className="p-1.5 text-sub hover:text-text">
              <X size={14} />
            </button>
          )}
          {link && known && (
            <button type="submit" disabled={disabled || busy}
              className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded-lg bg-main text-bg disabled:opacity-60">
              {busy && <Loader2 size={12} className="animate-spin" />}
              {busy ? 'Checking' : 'Open'}
            </button>
          )}
        </span>
      </form>
      {/* phones: under the box, out of the way of the results */}
      {!(phone && typed) && <div className="flex items-stretch gap-2">{actions}</div>}
      </div>

      {checking && (
        <p className="mt-2 px-1 text-[11px] text-sub fade-in flex items-center gap-1.5"><Loader2 size={11} className="animate-spin" /> checking if Lemody has it…</p>
      )}
      {link && known && (
        <p className="mt-2 px-1 text-[11px] text-sub fade-in">Already in Lemody: <span className="text-text">{known.title}</span>
          {checked?.song?.artist && <span> · {checked.song.artist}</span>}</p>
      )}
      {link?.kind === 'other' && (
        <p role="alert" className="mt-2 surface rounded-xl p-3 text-[13px] text-error fade-in">{YOUTUBE_ONLY}</p>
      )}
      {missing && link && (
        <div className="mt-2 surface rounded-xl p-3 fade-in">
          <p className="text-[13px] text-text">This song isn’t in Lemody yet.</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
            <button type="button" disabled={disabled || busy} onClick={() => onAsk(link.url)}
              className="flex items-center gap-1.5 rounded-full bg-main text-bg text-xs font-medium px-4 py-1.5 disabled:opacity-60">
              {busy && <Loader2 size={12} className="animate-spin" />} Ask Lemody to add it
            </button>
            <span className="text-[11px] text-sub">about a week · then it’s in your songs</span>
          </div>
          {similar.length > 0 && (
            <div className="mt-3 pt-2.5 border-t border-line">
              <div className="text-[10px] uppercase tracking-wider text-sub mb-1">Same name in Lemody</div>
              {similar.map((s) => {
                const t = tidyTitle(s.title, s.artist ?? '')
                return (
                  <button key={s.id} type="button" disabled={disabled} onClick={() => { preview.stop(); onOpen(s.id) }}
                    className="group w-full flex items-center gap-2 py-1 text-left min-w-0">
                    <Play size={11} className="text-main fill-current shrink-0" />
                    <span className="truncate text-[13px] text-text group-hover:text-main">{t.title}</span>
                    {t.artist && <span className="truncate text-[11px] text-sub">{t.artist}</span>}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {typed && !link && (
        <div className="mt-2 surface rounded-xl p-1 fade-in" role="listbox" aria-label="songs found">
          {loading && !catalog.length ? (
            <ResultSkeleton />
          ) : found.length ? (
            found.map((s, i) => (
              <div key={s.id}>
              {s.line && !found[i - 1]?.line && <div className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wider text-sub">From the lyrics</div>}
              <div
                role="option"
                aria-selected={i === sel}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setSel(i)}
                // the highlighted row (for the keyboard / mouse) — not on touch screens, where it read as a stuck hover
                className={cx('group flex items-center gap-3 px-1.5 py-1.5 rounded-lg', i === sel && '[@media(pointer:fine)]:bg-sub-alt/60')}
              >
                <span className="relative shrink-0">
                  <Cover id={s.id} className="w-11 rounded-lg" />
                  <span className="absolute inset-0 flex items-center justify-center scale-90"><PreviewButton id={s.id} has={canPreview(s.id)} preview={preview} over /></span>
                </span>
                <button type="button" disabled={!!opening} onClick={() => { preview.stop(); onOpen(s.id) }} className="flex-1 min-w-0 text-left leading-tight">
                  <span className="block text-[14.5px] font-medium text-text group-hover:text-main truncate">{s.shownTitle}</span>
                  {s.shownArtist && <span className="block mt-0.5 text-[12px] text-sub truncate">{s.shownArtist}</span>}
                  {s.line && <span className="block mt-0.5 text-[12px] text-sub italic truncate">“{s.line}”</span>}
                </button>
                <span className="shrink-0 flex items-center gap-2 text-[12px] text-sub tabular-nums pr-1">
                  {opening === s.id ? (
                    <span className="flex items-center gap-1 text-main"><Loader2 size={12} className="animate-spin" /> opening</span>
                  ) : (
                    <>
                      {s.duration ? formatTime(s.duration) : null}
                      <ArrowRight size={13} className="hidden sm:block opacity-0 group-hover:opacity-100" />
                    </>
                  )}
                </span>
              </div>
              </div>
            ))
          ) : lyricsPending ? (
            <ResultSkeleton />
          ) : (
            <div className="px-3 py-3 text-[13px] text-sub leading-relaxed">
              <span className="text-text">No “{q.trim()}” in Lemody yet.</span> Upload the song, or paste its YouTube link here.{' '}
              <a href={youtubeSearch(q)} target="_blank" rel="noreferrer" className="text-main underline underline-offset-2 whitespace-nowrap">search on YouTube ↗</a>
            </div>
          )}
          {preview.error && <div className="px-3 pb-2 text-[11px] text-error">{preview.error}</div>}
        </div>
      )}
    </div>
  )
}

/** "· 12 plays": how many results people got on this song in Lemody. */
export function Plays({ n }: { n?: number }) {
  return n ? <span className="text-[11px] text-sub/70 ml-2 tabular-nums whitespace-nowrap">· {n} play{n > 1 ? 's' : ''}</span> : null
}

function ResultSkeleton() {
  return (
    <div aria-label="loading songs" className="flex flex-col gap-1 p-1">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-3 px-1 py-1.5">
          <span className="w-11 h-11 rounded-lg skeleton" />
          <span className="h-3 rounded skeleton" style={{ width: `${55 - i * 12}%` }} />
        </div>
      ))}
    </div>
  )
}

export type Preview = ReturnType<typeof usePreview>

/** ▶ — 10 seconds of the song, with a ring that fills while it plays. */
export function PreviewButton({ id, has, preview, over }: { id: string; has: boolean; preview: Preview; /** it sits on a song's picture */ over?: boolean }) {
  const playing = preview.playing === id
  const loading = preview.loading === id
  return (
    <Tip tip={has ? (playing && !loading ? 'stop' : 'watch 10 seconds') : 'no preview for this song'}>
      <button
        type="button"
        disabled={!has}
        onClick={(e) => (playing && !loading ? preview.stop() : preview.play(id, e.currentTarget))}
        aria-label={playing && !loading ? 'stop preview' : 'watch a 10-second preview'}
        className={cx('relative w-7 h-7 rounded-full flex items-center justify-center transition-colors disabled:opacity-30',
          playing ? 'bg-main text-bg' : over ? 'bg-black/50 text-white hover:bg-main hover:text-bg' : 'bg-sub-alt text-text hover:bg-main hover:text-bg')}
      >
        {loading ? <Loader2 size={13} className="animate-spin" /> : playing ? <Pause size={12} /> : <Play size={12} className="ml-0.5" />}
        {playing && (
          <svg viewBox="0 0 32 32" className="absolute -inset-[3px] w-[calc(100%+6px)] h-[calc(100%+6px)] -rotate-90 pointer-events-none" aria-hidden>
            <circle cx="16" cy="16" r="15" fill="none" stroke="var(--main)" strokeOpacity=".25" strokeWidth="2" />
            <circle cx="16" cy="16" r="15" fill="none" stroke="var(--main)" strokeWidth="2" strokeDasharray={94.2}
              strokeDashoffset={94.2 * (1 - preview.progress)} strokeLinecap="round" />
          </svg>
        )}
      </button>
    </Tip>
  )
}

/** One preview at a time: the song's own video in a small window (see PreviewWindow). */
export function usePreview() {
  const st = usePreviewState()
  return {
    play: playPreview,
    stop: stopPreview,
    playing: st.id,
    loading: st.loading ? st.id : null,
    progress: st.progress,
    error: st.error,
  }
}

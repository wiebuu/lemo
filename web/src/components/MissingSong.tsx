import { useEffect, useState } from 'react'
import { Check, Plus, X } from 'lucide-react'
import { analyzer, type CatalogItem } from '../api/analyzer'
import { signedIn } from '../auth/firebase'
import { readyAlike } from '../lib/alike'
import { tidyTitle } from '../lib/titles'
import { showMissing, useMissing } from '../state/missingSong'
import { noteRequested } from '../state/notifications'
import { askSignIn } from '../state/signInAsk'
import { studio } from '../state/studio'
import { Cover } from './Cover'

/** A song that isn't ready to sing yet: ask for it, or sing one like it now. */
export function MissingSong() {
  const id = useMissing()
  return id ? <Card key={id} id={id} /> : null
}

function Card({ id }: { id: string }) {
  const [songs, setSongs] = useState<CatalogItem[]>([])
  const [state, setState] = useState<'idle' | 'sending' | 'asked'>('idle')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => void analyzer.catalog().then(setSongs, () => {}), [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      showMissing(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  const song = songs.find((s) => s.id === id)
  const t = tidyTitle(song?.title ?? '', song?.artist ?? '')
  const open = (target: string) => {
    showMissing(null)
    void studio.loadAnalyzed(target)
  }
  const ask = async () => {
    if (!signedIn()) return askSignIn('request') // requests are kept in an account
    setState('sending')
    setError(null)
    try {
      const r = await analyzer.requestSong(`https://www.youtube.com/watch?v=${id.slice(3)}`)
      if (r.state === 'ready') return open(r.id)
      noteRequested(r)
      setState('asked')
    } catch (e) {
      setError((e as Error).message)
      setState('idle')
    }
  }
  const alike = readyAlike(song, songs, 6)
  return (
    <div className="overlay-in fixed inset-0 z-[75] bg-black/55 flex items-end sm:items-center justify-center sm:p-6"
      onMouseDown={(e) => e.target === e.currentTarget && showMissing(null)}>
      <div role="dialog" aria-modal aria-labelledby="missing-title"
        className="modal-in sheet-in modal-card relative w-full sm:max-w-md max-h-[88dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-2xl p-5 pb-[max(1.25rem,var(--safe-b))] sm:p-6">
        <button type="button" onClick={() => showMissing(null)} aria-label="close" className="absolute right-3 top-3 w-9 h-9 rounded-full text-sub hover:text-text flex items-center justify-center"><X size={17} /></button>
        <div className="flex items-center gap-4 pr-8">
          <Cover id={id} className="w-[4.75rem] shrink-0 rounded-xl" />
          <div className="min-w-0">
            <h2 id="missing-title" className="text-[18px] font-semibold tracking-tight leading-tight text-text line-clamp-2">{t.title || 'This song'}</h2>
            {t.artist && <p className="mt-0.5 truncate text-[13.5px] text-sub">{t.artist}</p>}
          </div>
        </div>
        {state === 'asked' ? (
          <p role="status" className="mt-4 rounded-xl bg-main/10 px-4 py-3 text-[14px] leading-relaxed text-text flex gap-2.5"><Check size={17} className="mt-0.5 shrink-0 text-main" /> It’s on the list. We’ll tell you when it’s ready, usually within a week.</p>
        ) : (
          <>
            <p className="mt-4 text-[14px] leading-relaxed text-sub">This song isn’t ready to sing yet. Ask for it and it’s usually added within a week.</p>
            <button type="button" onClick={() => void ask()} disabled={state === 'sending'}
              className="mt-3.5 w-full h-11 rounded-full bg-main text-bg text-[14.5px] font-semibold flex items-center justify-center gap-1.5 active:scale-[.98] transition-transform disabled:opacity-60">
              <Plus size={17} /> {state === 'sending' ? 'Asking…' : 'Ask for this song'}
            </button>
            {error && <p role="alert" className="mt-2.5 text-[13px] text-error">{error}</p>}
          </>
        )}
        {alike.length > 0 && (
          <>
            <h3 className="mt-5 mb-1.5 text-[14px] font-semibold tracking-tight text-text">Sing one of these now</h3>
            <ul className="-mx-2">
              {alike.map((s) => {
                const x = tidyTitle(s.title, s.artist ?? '')
                return (
                  <li key={s.id}>
                    <button type="button" onClick={() => open(s.id)} className="w-full flex items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-sub-alt transition-colors">
                      <Cover id={s.id} className="w-10 shrink-0 rounded-lg" />
                      <span className="min-w-0">
                        <span className="block truncate text-[14px] text-text">{x.title}</span>
                        <span className="block truncate text-[12px] text-sub">{x.artist}</span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}

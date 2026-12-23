import { useRef } from 'react'
import { canPreview } from '../lib/previewVideo'
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import type { CatalogItem, FeaturedItem } from '../api/analyzer'
import { countsLine } from '../lib/library'
import { formatTime } from '../lib/music'
import { Cover } from './Cover'
import { LikeButton } from './Like'
import { PreviewButton, type Preview } from './SongSearch'
import { cx } from './ui'

/**
 * One featured group as a row of songs that scrolls sideways, each with its video's
 * picture. Tap one to sing it; ▶ plays 10 seconds first.
 */
export function FeaturedShelf({ label, items, counts, opening, preview, onOpen, onAll }: {
  label: string
  items: FeaturedItem[]
  /** every song's views and times sung, by id */
  counts: Map<string, CatalogItem>
  opening: string | null
  preview: Preview
  onOpen: (id: string) => void
  /** every song of this group */
  onAll?: () => void
}) {
  const row = useRef<HTMLDivElement>(null)
  const scroll = (dir: number) => row.current?.scrollBy({ left: dir * row.current.clientWidth * 0.8, behavior: 'smooth' })
  return (
    <section className="mb-3 sm:mb-5">
      <div className="flex items-center gap-2 mb-2 sm:mb-2.5">
        <h2 className="text-[14px] sm:text-[16px] font-semibold tracking-tight text-text first-letter:uppercase">{label}</h2>
        <span className="flex-1" />
        {onAll && <button type="button" onClick={onAll} aria-label={`all ${label} songs`} className="text-[12px] text-sub hover:text-text py-0.5">see all</button>}
        <span className="hidden [@media(pointer:fine)]:flex gap-0.5">
          <button type="button" aria-label={`scroll ${label} back`} onClick={() => scroll(-1)} className="p-1 rounded-full text-sub hover:text-text hover:bg-sub-alt"><ChevronLeft size={16} /></button>
          <button type="button" aria-label={`scroll ${label} on`} onClick={() => scroll(1)} className="p-1 rounded-full text-sub hover:text-text hover:bg-sub-alt"><ChevronRight size={16} /></button>
        </span>
      </div>
      <div ref={row} className="shelf flex gap-2.5 sm:gap-4 overflow-x-auto snap-x snap-mandatory pb-1">
        {items.map((f) => {
          const busy = !f.ready && f.stage && !['failed', 'cancelled'].includes(f.stage)
          const status = f.ready ? null : busy ? (f.stage === 'queued' || f.stage === 'waiting' ? 'queued' : `${Math.round(f.progress * 100)}%`) : 'not ready'
          const c = f.id ? counts.get(f.id) : undefined
          const isOpening = !!opening && opening === f.id
          return (
            <div key={f.id ?? f.title} className="group relative snap-start shrink-0 w-[7.75rem] sm:w-[9.5rem]">
              <button type="button" disabled={!f.ready || !f.id || !!opening} onClick={() => f.id && onOpen(f.id)}
                aria-label={`sing ${f.title}${f.artist ? ` by ${f.artist}` : ''}`}
                className="block w-full text-left disabled:cursor-default">
                <span className="relative block rounded-xl overflow-hidden">
                  <Cover id={f.id} className={cx('transition-transform duration-500 ease-out', f.ready ? 'group-hover:scale-[1.04]' : 'opacity-50')} />
                  {/* a hairline, so a dark picture still has an edge on a dark page */}
                  <span className="absolute inset-0 rounded-xl ring-1 ring-inset ring-text/10 group-hover:ring-main/60 transition-shadow" />
                  {f.duration ? <span className="absolute left-1.5 bottom-1.5 rounded-md bg-black/65 px-1.5 py-px text-[10px] text-white tabular-nums">{formatTime(f.duration)}</span> : null}
                  {isOpening && <span className="absolute inset-0 bg-black/55 text-white text-[12px] flex items-center justify-center gap-1.5"><Loader2 size={13} className="animate-spin" />opening</span>}
                </span>
                <span className={cx('mt-1.5 sm:mt-2 pr-6 block text-[13px] sm:text-[14px] font-medium leading-tight truncate', f.ready ? 'text-text group-hover:text-main' : 'text-sub')} title={f.title}>{f.title}</span>
                <span className="mt-0.5 block text-[11.5px] sm:text-[12px] text-sub truncate leading-tight">{f.artist || '\u00a0'}</span>
                <span className="mt-0.5 block text-[10.5px] sm:text-[11px] text-sub/80 tabular-nums leading-tight truncate">
                  {status ? <span className="inline-flex items-center gap-1">{busy && status !== 'queued' && <Loader2 size={10} className="animate-spin" />}{status}</span> : (c && countsLine(c)) || '\u00a0'}
                </span>
              </button>
              {/* over the picture's own square: ▶ in its corner, ♥ just under it beside the name */}
              <span className="absolute inset-x-0 top-0 aspect-square pointer-events-none">
                {f.ready && f.id && !isOpening && (
                  <span className="absolute right-1.5 bottom-1.5 pointer-events-auto">
                    <PreviewButton id={f.id} has={canPreview(f.id)} preview={preview} over />
                  </span>
                )}
                {f.id && (
                  <span className="absolute right-0.5 top-full mt-[5px] sm:mt-[7px] pointer-events-auto">
                    <LikeButton id={f.id} size={14} />
                  </span>
                )}
              </span>
            </div>
          )
        })}
      </div>
    </section>
  )
}

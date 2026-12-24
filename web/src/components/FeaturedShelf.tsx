import { useMemo, useRef } from 'react'
import { canPreview } from '../lib/previewVideo'
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import type { FeaturedItem } from '../api/analyzer'
import { useLikes } from '../state/library'
import { Cover } from './Cover'
import { LikeButton } from './Like'
import { PreviewButton, type Preview } from './SongSearch'
import { cx } from './ui'

/** Shown as you point at the song (a mouse), or reach it with the keyboard. */
const HOVER = '[@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'

/**
 * One featured group as a row of songs that scrolls sideways, each with its video's
 * picture. Tap one to sing it; ▶ plays 10 seconds first.
 */
export function FeaturedShelf({ label, items, opening, preview, onOpen, onAll }: {
  label: string
  items: FeaturedItem[]
  opening: string | null
  preview: Preview
  onOpen: (id: string) => void
  /** every song of this group */
  onAll?: () => void
}) {
  const row = useRef<HTMLDivElement>(null)
  const likes = useLikes().ids
  const liked = useMemo(() => new Set(likes), [likes])
  const scroll = (dir: number) => row.current?.scrollBy({ left: dir * row.current.clientWidth * 0.8, behavior: 'smooth' })
  return (
    <section className="mb-5 sm:mb-8">
      <div className="flex items-center gap-2 mb-2 sm:mb-2.5">
        <h2 className="text-[15px] sm:text-[17px] font-semibold tracking-tight text-text first-letter:uppercase">{label}</h2>
        <span className="flex-1" />
        {onAll && <button type="button" onClick={onAll} aria-label={`all ${label} songs`} className="text-[13px] text-sub hover:text-text py-1">See all</button>}
        <span className="hidden [@media(pointer:fine)]:flex gap-0.5">
          <button type="button" aria-label={`scroll ${label} back`} onClick={() => scroll(-1)} className="p-1 rounded-full text-sub hover:text-text hover:bg-sub-alt"><ChevronLeft size={16} /></button>
          <button type="button" aria-label={`scroll ${label} on`} onClick={() => scroll(1)} className="p-1 rounded-full text-sub hover:text-text hover:bg-sub-alt"><ChevronRight size={16} /></button>
        </span>
      </div>
      <div ref={row} className="shelf flex gap-2.5 sm:gap-4 overflow-x-auto snap-x snap-mandatory pb-1">
        {items.map((f) => {
          const busy = !f.ready && f.stage && !['failed', 'cancelled'].includes(f.stage)
          const status = f.ready ? null : busy ? (f.stage === 'queued' || f.stage === 'waiting' ? 'Queued' : `Getting ready ${Math.round(f.progress * 100)}%`) : 'Not ready yet'
          const isOpening = !!opening && opening === f.id
          return (
            <div key={f.id ?? f.title} className="group relative snap-start shrink-0 w-[8.25rem] sm:w-[9.5rem]">
              <button type="button" disabled={!f.ready || !f.id || !!opening} onClick={() => f.id && onOpen(f.id)}
                aria-label={`sing ${f.title}${f.artist ? ` by ${f.artist}` : ''}`}
                className="block w-full text-left disabled:cursor-default">
                <span className="relative block rounded-xl overflow-hidden">
                  <Cover id={f.id} className={cx('transition-transform duration-500 ease-out', f.ready ? 'group-hover:scale-[1.04]' : 'opacity-50')} />
                  {/* a hairline, so a dark picture still has an edge on a dark page */}
                  <span className="absolute inset-0 rounded-xl ring-1 ring-inset ring-text/10 group-hover:ring-main/60 transition-shadow" />
                  {isOpening && <span className="absolute inset-0 bg-black/55 text-white text-[12px] flex items-center justify-center gap-1.5"><Loader2 size={13} className="animate-spin" />Opening</span>}
                </span>
                <span className={cx('mt-2 block text-[13.5px] sm:text-[14px] font-medium leading-tight truncate', f.ready ? 'text-text group-hover:text-main' : 'text-sub')} title={f.title}>{f.title}</span>
                <span className="mt-0.5 block text-[12px] sm:text-[12.5px] text-sub truncate leading-tight">{status ?? (f.artist || '\u00a0')}</span>
              </button>
              {/* over the picture: watch 10 seconds, and like. With a mouse they come as you point at the song; a heart you gave stays. */}
              <span className="absolute inset-x-0 top-0 aspect-square pointer-events-none">
                {f.ready && f.id && !isOpening && (
                  <span className={cx('absolute right-1.5 bottom-1.5 pointer-events-auto transition-opacity', preview.playing !== f.id && HOVER)}>
                    <PreviewButton id={f.id} has={canPreview(f.id)} preview={preview} over />
                  </span>
                )}
                {f.id && !isOpening && (
                  <span className={cx('absolute right-1.5 top-1.5 pointer-events-auto transition-opacity', !liked.has(f.id) && `${HOVER} [@media(hover:none)]:hidden`)}>
                    <LikeButton id={f.id} size={14} className="w-7 h-7 m-0! p-0! flex items-center justify-center bg-black/50 text-white!" />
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

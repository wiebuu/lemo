import { useEffect, useState } from 'react'
import { ChevronRight, Crown, MicVocal } from 'lucide-react'
import { analyzer, type TopEntry } from '../api/analyzer'
import { useAuth } from '../auth/firebase'
import { tidyTitle } from '../lib/titles'
import { navigate } from '../pages/router'
import { LetterAvatar } from './LetterAvatar'
import { levelOf, LEVELS } from './levels'
import { shownName } from './SingerName'
import { cx } from './ui'

/** The start page's glance at the leaderboard: who leads each difficulty today (computers only: a phone has no room). */
export function Leaders({ className }: { className?: string }) {
  const ready = useAuth().status !== 'loading'
  const [entries, setEntries] = useState<TopEntry[] | null>(null)
  useEffect(() => {
    if (!ready || !matchMedia('(min-width: 1024px)').matches) return
    let live = true
    analyzer.top().then((d) => live && setEntries(d.entries), () => live && setEntries([]))
    return () => {
      live = false
    }
  }, [ready])
  return (
    <section aria-label="today’s leaders" className={cx('rounded-2xl surface p-2', className)}>
      <button type="button" onClick={() => navigate('/top')} className="group w-full flex items-center gap-2 px-2 pt-1 pb-1.5 text-[14px] font-medium text-text">
        <Crown size={15} className="text-main" /> Today’s leaders
        <span className="flex-1" />
        <span className="flex items-center text-[12px] font-normal text-sub group-hover:text-text">See all <ChevronRight size={13} /></span>
      </button>
      {LEVELS.map(({ cents, name }) => {
        const e = entries?.find((x) => (x.level ?? levelOf(x.toleranceCents)) === cents) // best first
        return (
          <button key={cents} type="button" onClick={() => navigate(`/top?level=${name}`)}
            className="w-full h-11 grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-2.5 px-2 rounded-xl text-left hover:bg-text/5 transition-colors">
            {e?.photo ? <img src={e.photo} alt="" referrerPolicy="no-referrer" className="w-7 h-7 rounded-full object-cover" />
              : e?.username ? <LetterAvatar name={e.name} className="w-7 h-7" />
                : <span className="w-7 h-7 rounded-full border border-line text-sub flex items-center justify-center"><MicVocal size={12} /></span>}
            <span className="min-w-0 leading-tight">
              <span className="block text-[13px] text-text truncate">{e ? shownName(e.name) : entries ? 'Nobody yet' : '…'}</span>
              <span className="block text-[12px] text-sub truncate">{e ? tidyTitle(e.title ?? '', e.artist ?? '').title || 'A song' : entries ? '\u00a0' : '\u00a0'}</span>
            </span>
            <span className="text-right leading-tight">
              <span className="block text-[13px] text-text font-medium tabular-nums">{e ? `${(e.score * 100).toFixed(1)}%` : '–'}</span>
              <span className="block text-[12px] text-sub capitalize">{name}</span>
            </span>
          </button>
        )
      })}
    </section>
  )
}

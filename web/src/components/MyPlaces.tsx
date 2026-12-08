import { useState } from 'react'
import { ChevronRight, Crown } from 'lucide-react'
import type { TopEntry } from '../api/analyzer'
import { tidyTitle } from '../lib/titles'

const FEW = 3

/** "You're on today's top": your places there, each one a tap away from its row. */
export function MyPlaces({ entries, onPick, slim }: { entries: TopEntry[]; onPick: (e: TopEntry) => void; /** one line, for your best place (the leaderboard, which has to fit the screen) */ slim?: boolean }) {
  const [all, setAll] = useState(false)
  const mine = entries.filter((e) => e.mine)
  if (!mine.length) return null
  if (slim) {
    const best = mine[0]
    return (
      <button type="button" onClick={() => onPick(best)} className="not-prose w-full flex items-center gap-2 rounded-xl border border-main/30 bg-main/10 px-3 h-9 text-left">
        <Crown size={13} className="text-main shrink-0" />
        <span className="flex-1 min-w-0 truncate text-[12px] sm:text-sm text-text">
          You’re <b className="text-main">#{best.rank}</b> with {tidyTitle(best.title ?? '', best.artist ?? '').title || 'a song'}{mine.length > 1 ? ` · ${mine.length - 1} more` : ''}
        </span>
        <span className="text-main tabular-nums text-[12.5px] sm:text-sm font-medium shrink-0">{(best.score * 100).toFixed(2)}%</span>
        <ChevronRight size={14} className="text-sub shrink-0" />
      </button>
    )
  }
  return (
    <div className="not-prose rounded-xl border border-main/30 bg-main/10 px-2 py-2">
      <div className="flex items-center gap-1.5 px-1 pb-1 text-[10px] sm:text-[11px] uppercase tracking-wider text-text">
        <Crown size={12} className="text-main shrink-0" />
        you’re on today’s top{mine.length > 1 ? ` · ${mine.length} songs` : ''}
      </div>
      {(all ? mine : mine.slice(0, FEW)).map((e) => {
        const t = tidyTitle(e.title ?? '', e.artist ?? '')
        return (
          <button key={e.id} type="button" onClick={() => onPick(e)} aria-label={`show your place ${e.rank} on today’s top`}
            className="w-full flex items-center gap-2 rounded-lg px-1 py-1.5 text-left hover:bg-sub-alt/60 transition-colors">
            <span className="text-main font-semibold tabular-nums text-sm sm:text-base w-9 shrink-0">#{e.rank}</span>
            <span className="flex-1 min-w-0 truncate text-[12px] sm:text-sm text-text">
              {t.title || 'a song'}{t.artist ? <span className="text-sub"> · {t.artist}</span> : null}
            </span>
            <span className="text-main tabular-nums text-[13px] sm:text-sm font-medium shrink-0">{(e.score * 100).toFixed(2)}%</span>
            <ChevronRight size={14} className="text-sub shrink-0" />
          </button>
        )
      })}
      {mine.length > FEW && (
        <button type="button" onClick={() => setAll((v) => !v)} className="px-1 pt-1 text-[11px] text-sub hover:text-text">
          {all ? 'show fewer' : `show all ${mine.length}`}
        </button>
      )}
    </div>
  )
}

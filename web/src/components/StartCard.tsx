import { useEffect, useState } from 'react'
import { FastForward } from 'lucide-react'
import { formatTime } from '../lib/music'
import { studio } from '../state/studio'
import { cx, useStudio } from './ui'

/** A wait worth saying something about, and how long before the first line "skip" lands (time to breathe in). */
const LONG = 7
const LEAD = 3

/**
 * Before the singing starts the graph is empty: this says why, and when to come in, and skips the
 * music if you'd rather start. Before the first play it also says what to press.
 */
export function StartCard() {
  const s = useStudio()
  const first = s.track?.notes[0]?.startTime ?? s.phrases[0]?.start ?? null
  const [t, setT] = useState(0)
  useEffect(() => {
    const read = () => setT(studio.heardTime())
    read()
    const id = setInterval(read, 250)
    return () => clearInterval(id)
  }, [s.track?.id])
  if (!s.track || first === null || s.lastResult || s.busy || s.loop) return null
  const left = first - t
  const fresh = !s.playing && !s.session && t < 0.5
  const waiting = left > LEAD + 0.5 && first > LONG
  if (!fresh && !waiting) return null
  return (
    <div className="absolute inset-x-0 bottom-3 sm:bottom-6 z-10 flex justify-center px-3 pointer-events-none">
      <div className="fade-in pointer-events-auto max-w-full flex items-center gap-3 rounded-2xl modal-card shadow-xl pl-4 pr-2 py-2" onClick={(e) => e.stopPropagation()}>
        <div className={cx('min-w-0 leading-snug', !waiting && 'pr-2')}>
          <div className="text-[13px] sm:text-[14px] font-medium text-text">
            {fresh ? <>Press <span className="text-main">Sing</span> to start</> : 'Just music for now'}
          </div>
          <div className="text-[11.5px] sm:text-[12.5px] text-sub tabular-nums">
            {!waiting ? 'Follow the grey line with your voice'
              : fresh ? `The singing begins at ${formatTime(first)}` : `The singing begins in ${Math.max(1, Math.ceil(left))} s`}
          </div>
        </div>
        {/* (a test records from where it started: no jumping about in it) */}
        {waiting && !s.session && (
          <button type="button" onClick={() => studio.seek(Math.max(0, first - LEAD))}
            className="shrink-0 h-9 px-3.5 rounded-full bg-sub-alt text-text text-[12.5px] font-medium inline-flex items-center gap-1.5 hover:text-main active:scale-[.97] transition-all">
            <FastForward size={14} /> Skip intro
          </button>
        )}
      </div>
    </div>
  )
}

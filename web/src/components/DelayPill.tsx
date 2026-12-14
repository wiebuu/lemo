import { Check, Timer } from 'lucide-react'
import { studio } from '../state/studio'
import { useStudio } from './ui'

/**
 * The delay fix, as a small button that is always in view (bottom corner of the graph, so on
 * a phone nothing is scrolled to): while singing, once a steady delay is found; on the results,
 * for the delay found in the take (or to take back one that was fixed).
 */
export function DelayPill() {
  const s = useStudio()
  if (s.viewing || s.busy) return null
  const r = s.lastResult
  let body: React.ReactNode = null
  if (s.replay && r) {
    if (s.autoSync) {
      body = (
        <Pill icon={<Check size={13} />} text={`In sync (${s.autoSync.ms > 0 ? '+' : '−'}${Math.abs(s.autoSync.ms)} ms)`}
          action="Undo" onClick={() => studio.undoAutoSync()} />
      )
    } else if (Math.abs(r.timeOffsetMs) >= 60) {
      body = (
        <Pill icon={<Timer size={13} />} text={`Your voice is ${Math.abs(r.timeOffsetMs)} ms ${r.timeOffsetMs > 0 ? 'late' : 'early'}`}
          action="Fix delay" strong onClick={() => studio.applySyncFix(r.timeOffsetMs)} />
      )
    }
  } else if (s.delayDone) {
    body = (
      <Pill icon={<Check size={13} />} text={s.delayDone.auto ? 'Delay fixed for you' : 'Delay fixed'} action="Undo" onClick={() => studio.undoDelayFix()} />
    )
  } else if (s.delayHint) {
    const ms = s.delayHint.ms
    body = (
      <Pill icon={<Timer size={13} />} text={`You're singing ${Math.abs(ms)} ms ${ms > 0 ? 'late' : 'early'}`}
        action="Fix delay" strong onClick={() => studio.fixDelayNow()} />
    )
  }
  if (!body) return null
  return (
    <div className="absolute z-10 right-2 bottom-2 sm:right-3 sm:bottom-3 max-w-[calc(100%-1rem)]" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      {body}
    </div>
  )
}

function Pill({ icon, text, action, onClick, strong }: { icon: React.ReactNode; text: string; action: string; onClick: () => void; strong?: boolean }) {
  return (
    <div className="coach-in flex items-center gap-2 rounded-full modal-card shadow-lg pl-3 pr-1 h-8 text-xs text-text" role="status">
      <span className="text-main shrink-0">{icon}</span>
      <span className="truncate">{text}</span>
      <button type="button" onClick={onClick}
        className={'shrink-0 h-6 px-3 rounded-full text-xs font-medium ' + (strong ? 'bg-main text-bg' : 'bg-sub-alt text-text hover:text-main')}>
        {action}
      </button>
    </div>
  )
}

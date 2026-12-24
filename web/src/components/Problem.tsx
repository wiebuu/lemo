import { CircleAlert, X } from 'lucide-react'
import { studio } from '../state/studio'
import { useStudio } from './ui'

/** What went wrong, in words: never a server's own page or a stack of code. */
export function plainProblem(text: string): string {
  const t = text.trim()
  if (/<[a-z!/]/i.test(t) || t.length > 240) return 'Something went wrong. Please try again.'
  if (/^(TypeError: )?(failed to fetch|load failed|networkerror)/i.test(t)) return 'Lemody can’t be reached. Check your connection and try again.'
  return t
}

/**
 * Something went wrong. With a song open: in the middle of the graph's space (there's nothing to follow
 * then), so the buttons below stay free. Without one: a row of its own under the header.
 */
export function Problem({ onPick }: { /** with a song open: choose another one */ onPick?: () => void }) {
  const s = useStudio()
  const text = s.error ?? s.micError
  if (!text) return null
  const card = (
    <div role="alert" className="fade-in relative w-full max-w-sm modal-card rounded-2xl px-4 py-3.5 pr-11 flex gap-3 text-left cursor-default" onClick={(e) => e.stopPropagation()}>
      <CircleAlert size={18} className="shrink-0 mt-px text-error" />
      <div className="min-w-0">
        <p className="text-[13.5px] leading-snug text-text">{plainProblem(text)}</p>
        {onPick && s.error && (
          <button type="button" onClick={() => { studio.clearError(); onPick() }}
            className="mt-3 h-9 px-4 rounded-full bg-text text-bg text-[13px] font-medium active:scale-[.98]">Pick another song</button>
        )}
      </div>
      <button type="button" onClick={() => studio.clearError()} aria-label="dismiss"
        className="absolute top-2 right-2 w-8 h-8 rounded-full flex items-center justify-center text-sub hover:text-text hover:bg-sub-alt"><X size={16} /></button>
    </div>
  )
  return onPick
    ? <div className="absolute inset-0 z-20 flex items-center justify-center px-4 bg-bg/70" onPointerDown={(e) => e.stopPropagation()}>{card}</div>
    : <div className="shrink-0 flex justify-center pt-1 pb-3">{card}</div>
}

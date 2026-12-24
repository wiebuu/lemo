import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { AudioLines, FastForward, MicOff, Timer, Volume2, VolumeX, Waves, Wind } from 'lucide-react'
import { formatTime } from '../lib/music'
import { ISSUE_TEXT, type VoiceIssue } from '../lib/voiceCoach'
import { studio } from '../state/studio'
import { useStudio } from './ui'

const ICON: Record<VoiceIssue, typeof MicOff> = {
  muted: MicOff, clipping: Volume2, silent: VolumeX, noisy: Waves, 'noise-behind': Waves, quiet: AudioLines, unclear: Wind,
}

/** A wait worth saying something about, and how long before the first line "skip" lands (time to breathe in). */
const LONG = 7
const LEAD = 3

/** When the singing starts: the first note, or the first words where only a stray hum or two comes before them. */
export function singingFrom(notes: { startTime: number }[], lyrics: { start: number | null }[]): number | null {
  const note = notes[0]?.startTime ?? null
  const words = lyrics.find((l) => l.start !== null)?.start ?? null
  if (note === null || words === null || words <= note + 1) return note ?? words
  return notes.filter((n) => n.startTime < words - 0.5).length < 4 ? words : note
}

/** What to say before the singing starts: when it does, or (a song you've never sung) what to press. */
function useWait() {
  const s = useStudio()
  const first = useMemo(() => singingFrom((s.track?.notes ?? []).filter((n) => n.sung && !n.offLyrics), s.lyricsShown) ?? s.phrases[0]?.start ?? null, [s.track, s.lyricsShown, s.phrases])
  const [t, setT] = useState(0)
  useEffect(() => {
    const read = () => setT(studio.heardTime())
    read()
    const id = setInterval(read, 250)
    return () => clearInterval(id)
  }, [s.track?.id])
  if (!s.track || first === null || s.lastResult || s.busy || s.loop || s.error) return null
  const left = first - t
  const fresh = !s.playing && !s.session && t < 0.5
  if (left > LEAD + 0.5 && first > LONG)
    return {
      text: fresh ? `Singing starts at ${formatTime(first)}` : `Singing starts in ${Math.max(1, Math.ceil(left))} s`,
      // (a test records from where it started: no jumping about in it)
      skip: s.session ? null : () => studio.seek(Math.max(0, first - LEAD)),
    }
  return fresh && !s.attempts.length ? { text: 'Press Sing and follow the grey line', skip: null } : null
}

/**
 * The one line of help above the graph, in a row of its own so it never covers the melody. The most
 * useful thing right now: what keeps the mic from hearing you, a delay to fix, or when the singing starts.
 */
export function StageNote() {
  const s = useStudio()
  const wait = useWait()
  if (!s.replay && s.voiceIssue) {
    const Icon = ICON[s.voiceIssue]
    const { title, hint } = ISSUE_TEXT[s.voiceIssue]
    return (
      <div key={s.voiceIssue} role="status" aria-live="polite" className="coach-in flex items-center gap-2.5 min-w-0 leading-tight">
        <Icon size={18} className="shrink-0 text-flat" />
        <span className="min-w-0 sm:flex sm:items-baseline sm:gap-2">
          <span className="block text-[13px] sm:text-[14px] font-medium text-text">{title}</span>
          <span className="block text-[12px] sm:text-[13px] text-sub over-video">{hint}</span>
        </span>
      </div>
    )
  }
  if (!s.replay && !s.viewing && (s.delayDone || s.delayHint)) {
    const ms = s.delayHint?.ms ?? 0
    return (
      <div role="status" className="coach-in flex items-center gap-2 text-[12.5px] sm:text-[13px] text-text whitespace-nowrap">
        <Timer size={15} className="shrink-0 text-sub" />
        {s.delayDone ? 'Delay fixed' : `${Math.abs(ms)} ms ${ms > 0 ? 'late' : 'early'}`}
        <Action onClick={() => (s.delayDone ? studio.undoDelayFix() : studio.fixDelayNow())}>{s.delayDone ? 'Undo' : 'Fix delay'}</Action>
      </div>
    )
  }
  if (!wait) return null
  return (
    <div className="flex items-center gap-2.5 text-[12.5px] sm:text-[13px] text-sub over-video whitespace-nowrap tabular-nums">
      {wait.text}
      {wait.skip && <Action onClick={wait.skip}><FastForward size={13} /> Skip intro</Action>}
    </div>
  )
}

function Action({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick}
      className="shrink-0 h-8 px-3 rounded-full bg-sub-alt text-text text-[12.5px] font-medium inline-flex items-center gap-1.5 hover:text-main active:scale-[.97]">
      {children}
    </button>
  )
}

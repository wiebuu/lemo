import { useEffect, useRef } from 'react'
import { ArrowDown, ArrowUp, Check, TriangleAlert, Volume1, Volume2 } from 'lucide-react'
import { midiToNoteName } from '../lib/music'
import { studio } from '../state/studio'
import { ListenControls, VoiceSwitch } from './Results'
import { StageNote } from './StageNote'
import { cx, Tip, usePhone, useStudio } from './ui'

/**
 * The row above the graph. Practising and singing: the note you're on and which way to go, one line of
 * help in the middle, the mic's level. On the results: what to listen to, and the way back.
 */
export function LiveStats({ big }: { big?: boolean }) {
  const s = useStudio()
  const phone = usePhone()
  if (s.lastResult && !s.session)
    return (
      <div className="flex items-center justify-between sm:justify-end gap-2 min-h-10 sm:min-h-[2.75rem] short:min-h-9">
        {phone && s.canReplay ? <VoiceSwitch /> : <span />}
        <ListenControls noSwitch={phone} />
      </div>
    )
  // on a phone the help needs the meter's room
  const helping = phone && !!s.voiceIssue
  return (
    <div className={cx('grid items-center gap-2 transition-[min-height] duration-500',
      helping ? 'grid-cols-[auto_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]',
      big ? 'min-h-[3.25rem] sm:min-h-[4.5rem] short:min-h-10' : 'min-h-9 sm:min-h-[2.75rem] short:min-h-9')}>
      <LiveNote big={big} />
      <div className="min-w-0 flex justify-center"><StageNote /></div>
      {!helping && <div className="flex justify-end">{s.mic === 'on' && <MicLevel />}</div>}
    </div>
  )
}

/**
 * The note you're singing, and one sign for what to do. Updated directly (~20 times a second) by
 * showing and hiding, with no React render per frame.
 */
function LiveNote({ big }: { big?: boolean }) {
  const phone = usePhone()
  const note = useRef<HTMLSpanElement>(null)
  const icons = useRef<Record<string, HTMLSpanElement | null>>({})
  useEffect(
    () =>
      studio.onLive((l) => {
        if (!note.current) return
        const g = l.guidance
        note.current.textContent = l.midi !== null ? midiToNoteName(l.midi) : '' // nothing while nobody sings
        const show = (k: string, on: boolean) => {
          const el = icons.current[k]
          if (el) el.style.display = on ? 'inline-flex' : 'none'
        }
        show('on', g.pitch === 'on')
        show('up', g.pitch === 'higher')
        show('down', g.pitch === 'lower')
        show('more', g.dynamics === 'more')
        show('softer', g.dynamics === 'softer')
        show('clash', l.clash)
      }),
    [],
  )
  const reg = (k: string) => (el: HTMLSpanElement | null) => void (icons.current[k] = el)
  const hidden = { display: 'none' }
  const dir = phone ? 22 : 28
  const small = phone ? 17 : 22
  return (
    <div className="min-w-0 flex items-center gap-1 sm:gap-2 overflow-hidden">
      <Tip tip="The note you're singing right now.">
        <span ref={note} className={cx('font-medium tabular-nums text-main leading-none transition-[font-size] duration-500', big ? 'text-[2.1rem] sm:text-6xl short:text-3xl' : 'text-2xl sm:text-4xl short:text-2xl')} />
      </Tip>
      <span className="flex items-center gap-1 sm:gap-2">
        <span ref={reg('on')} style={hidden}><Tip tip="On the line"><Check className="text-main" size={dir} /></Tip></span>
        <span ref={reg('up')} style={hidden}><Tip tip="Go a little higher"><ArrowUp className="text-flat" size={dir} /></Tip></span>
        <span ref={reg('down')} style={hidden}><Tip tip="Go a little lower"><ArrowDown className="text-sharp" size={dir} /></Tip></span>
        <span ref={reg('more')} style={hidden}><Tip tip="Sing with more energy here"><Volume2 className="text-text" size={small} /></Tip></span>
        <span ref={reg('softer')} style={hidden}><Tip tip="Sing softer here"><Volume1 className="text-text" size={small} /></Tip></span>
        <span ref={reg('clash')} style={hidden}><Tip tip="This note clashes with the music: get back to the song’s key"><TriangleAlert className="text-error" size={small} /></Tip></span>
      </span>
    </div>
  )
}

/** A small bar that moves when the mic hears you. */
function MicLevel() {
  const meter = useRef<HTMLSpanElement>(null)
  useEffect(() => studio.onLive((l) => {
    if (meter.current) meter.current.style.width = `${Math.min(100, Math.sqrt(l.level) * 260)}%`
  }), [])
  return (
    <Tip tip="Microphone level: it moves when you sing.">
      <span className="fade-in w-12 sm:w-14 h-1 rounded-full bg-sub-alt overflow-hidden flex">
        <span ref={meter} className="h-full bg-main transition-[width] duration-75" style={{ width: 0 }} />
      </span>
    </Tip>
  )
}

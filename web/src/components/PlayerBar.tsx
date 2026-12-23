import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronFirst, LoaderCircle, Mic, MicOff, MicVocal, Music, Pause, Play, RefreshCcwDot, Repeat, SkipBack, SkipForward, Square, UserRound, Volume2, VolumeX } from 'lucide-react'
import { formatTime } from '../lib/music'
import { studio } from '../state/studio'
import { PREVIEW } from './previews'
import { cx, IconToggle, Menu, MenuLabel, Tip, useStudio } from './ui'

export function PlayerBar() {
  const s = useStudio()
  const fill = useRef<HTMLDivElement>(null)
  const cur = useRef<HTMLSpanElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const duration = studio.snap.track?.duration ?? 0

  useEffect(
    () =>
      studio.onLive((l) => {
        if (!fill.current) return
        const d = l.duration || 1
        fill.current.style.width = `${(Math.min(l.time, d) / d) * 100}%`
        if (cur.current) cur.current.textContent = formatTime(l.time)
      }),
    [],
  )

  const seekFromPointer = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect()
    studio.seek(((clientX - r.left) / r.width) * duration)
  }

  const disabled = !s.track || !!s.busy
  return (
    <div className="pb-2 pt-1 shrink-0">
      {/* seek bar */}
      <div className="flex items-center gap-2.5 sm:gap-3 text-[12px] text-sub tabular-nums">
        <span ref={cur} className="w-8 sm:w-10 text-right">0:00</span>
        <div
          ref={bar}
          className="group relative flex-1 h-4 cursor-pointer"
          onPointerDown={(e) => {
            if (disabled) return
            e.currentTarget.setPointerCapture(e.pointerId)
            seekFromPointer(e.clientX)
          }}
          onPointerMove={(e) => e.buttons === 1 && !disabled && seekFromPointer(e.clientX)}
        >
          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1 group-hover:h-1.5 transition-all rounded bg-sub-alt overflow-hidden">
            {/* how much of the song has arrived (the rest loads while you sing) */}
            {duration > 0 && s.loadedTime < duration && (
              <div className="absolute inset-y-0 left-0 bg-sub/35 rounded-full transition-[width] duration-300 ease-out"
                style={{ width: `${(s.loadedTime / duration) * 100}%` }} />
            )}
            {s.focus && duration > 0 && (
              <div className="absolute inset-y-0 bg-text/25 rounded"
                style={{ left: `${(s.focus.start / duration) * 100}%`, width: `${((s.focus.end - s.focus.start) / duration) * 100}%` }} />
            )}
            {s.loop && duration > 0 && (
              <div
                className="absolute inset-y-0 bg-sub/40"
                style={{ left: `${(s.loop.start / duration) * 100}%`, width: `${((s.loop.end - s.loop.start) / duration) * 100}%` }}
              />
            )}
            <div ref={fill} className="absolute inset-y-0 left-0 bg-grad rounded-full" style={{ width: 0 }} />
          </div>
          {duration > 0 &&
            s.phrases.map((p) => (
              <div
                key={p.index}
                className="absolute top-1/2 -translate-y-1/2 w-[2px] h-2 bg-bg pointer-events-none"
                style={{ left: `${(p.start / duration) * 100}%` }}
              />
            ))}
        </div>
        <span className="w-8 sm:w-10">{formatTime(duration)}</span>
      </div>

      {/* controls */}
      <div className="mt-1 grid grid-cols-[1fr_auto_1fr] items-center gap-2 max-[379px]:gap-0.5">
        <div className="sm:hidden">
          <VolumeMenu />
        </div>
        <div className="hidden sm:flex items-center gap-3 text-xs text-sub min-w-0">
          <Tip tip="Music volume — the instruments.">
            <label className="flex items-center gap-1.5">
              <Music size={14} className="shrink-0" />
              <input type="range" min={0} max={1} step={0.01} value={s.settings.backingVolume}
                onChange={(e) => studio.updateSettings({ backingVolume: Number(e.target.value) })} className="w-14 sm:w-20" />
            </label>
          </Tip>
          {s.replay ? (
            s.listenSource === 'me' ? (
              <Tip tip="Your voice — how loud your recording plays back.">
                <label className="flex items-center gap-1.5 text-main">
                  <MicVocal size={14} className="shrink-0" />
                  <input type="range" min={0} max={2} step={0.01} value={s.settings.voiceVolume}
                    onChange={(e) => studio.updateSettings({ voiceVolume: Number(e.target.value) })} className="w-14 sm:w-20" />
                </label>
              </Tip>
            ) : s.caps?.embed ? null : (
              <Tip tip="Original singer's volume.">
                <label className="flex items-center gap-1.5 text-main">
                  <UserRound size={14} className="shrink-0" />
                  <input type="range" min={0} max={1} step={0.01} value={s.settings.guideVolume}
                    onChange={(e) => studio.updateSettings({ guideVolume: Number(e.target.value) })} className="w-14 sm:w-20" />
                </label>
              </Tip>
            )
          ) : (
            s.caps?.hasGuide && (
              <Tip tip="Original singer's volume — turn it down as you get more confident.">
                <label className="flex items-center gap-1.5">
                  <UserRound size={14} className="shrink-0" />
                  <input type="range" min={0} max={1} step={0.01} value={s.settings.guideVolume}
                    onChange={(e) => studio.updateSettings({ guideVolume: Number(e.target.value) })} className="w-14 sm:w-20" />
                </label>
              </Tip>
            )
          )}
        </div>

        {/* the test button sits in the exact middle: the left and right halves get equal room */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 max-[379px]:gap-1 sm:gap-3">
          <div className="flex items-center justify-end gap-0.5 sm:gap-1.5">
          <IconToggle tip="Previous phrase (←)" onClick={() => studio.seekPhrase(-1)} disabled={disabled} why="Load a song first.">
            <SkipBack size={18} />
          </IconToggle>
          <span className="hidden sm:inline-flex">
            <IconToggle tip={s.focus ? 'Go to the start of your take' : 'Go to the beginning of the song'} onClick={() => studio.goToBeginning()} disabled={disabled} why="Load a song first.">
              <ChevronFirst size={19} />
            </IconToggle>
          </span>
          <button
            type="button"
            onClick={() => studio.togglePlay()}
            disabled={disabled}
            data-sfx="own"
            aria-label={s.buffering || s.preparing ? 'loading — tap to pause' : 'play / pause (space)'}
            // just listening: a quiet round button (the test, next to it, is the one to press)
            className="ml-0.5 w-11 h-11 shrink-0 rounded-full flex items-center justify-center surface text-text hover:text-main active:scale-95 transition-all disabled:opacity-35"
          >
            {s.buffering || (s.preparing && s.playSoon) ? <LoaderCircle size={20} className="animate-spin" /> : s.playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
          </button>
          </div>
          <Tip tip={s.session ? 'End the test and see your results (T)' : s.lastResult ? 'Start a new test from the same spot (T)' : 'Start a test — sing along and get scored (T)'}>
            <button
              type="button"
              onClick={() => studio.toggleTest()}
              disabled={disabled}
              data-sfx="own"
              aria-label={s.session ? 'end test' : 'start test'}
              // the main button: sing and get scored — the biggest, filled, and named
              className={cx(
                'h-12 min-w-[5.75rem] max-[379px]:min-w-[5.25rem] sm:min-w-[8.5rem] px-3.5 max-[379px]:px-2.5 sm:px-6 shrink-0 rounded-full flex items-center justify-center gap-2 text-[15px] sm:text-[16px] font-semibold tracking-tight whitespace-nowrap active:scale-95 transition-all disabled:opacity-35',
                s.session ? 'bg-error text-bg hover:brightness-110' : 'bg-main text-bg hover:brightness-110',
              )}
            >
              {s.session ? <Square size={13} fill="currentColor" className="shrink-0" /> : <MicVocal size={18} className="shrink-0" />}
              {s.session ? 'Finish' : s.lastResult ? <>{'Sing'}<span className="hidden sm:inline -ml-1">again</span></> : 'Sing'}
            </button>
          </Tip>
          <div className="flex items-center justify-start gap-0.5 sm:gap-1.5">
          <span className="hidden sm:inline-flex">
            <IconToggle tip="Start a test from the beginning of the song" onClick={() => studio.startTestFromBeginning()}
              disabled={disabled || s.session} why={s.session ? 'End the current test first.' : 'Load a song first.'}>
              <RefreshCcwDot size={18} />
            </IconToggle>
          </span>
          <IconToggle tip="Loop this phrase (L)" preview={PREVIEW.loop} onClick={() => studio.toggleLoop()} active={!!s.loop} disabled={disabled || !s.phrases.length} why="No phrases found in this song.">
            <Repeat size={18} />
          </IconToggle>
          <IconToggle tip="Next phrase (→)" onClick={() => studio.seekPhrase(1)} disabled={disabled} why="Load a song first.">
            <SkipForward size={18} />
          </IconToggle>
          </div>
        </div>

        <div className="flex items-center justify-end gap-1 text-xs">
          <div className="flex items-center gap-1">
          <Tip tip={s.mic === 'on' ? (s.muted ? 'Mic muted — click to unmute. Right-click to turn the mic off.' : 'Mic on — click to mute, right-click to turn off. (M)') : s.mic === 'starting' ? 'Starting the microphone…' : 'Turn the mic on to see your voice on the graph. Wired headphones work best. (M)'}>
            <button
              type="button"
              onClick={() => (s.mic === 'on' ? studio.toggleMute() : studio.toggleMic())}
              data-sfx="own"
              onContextMenu={(e) => {
                e.preventDefault()
                if (s.mic === 'on') studio.toggleMic()
              }}
              aria-label="microphone"
              className={cx(
                'flex items-center justify-center w-11 h-11 rounded-full transition-colors',
                s.mic === 'on' && !s.muted ? 'bg-main text-bg' : 'surface text-text hover:text-main',
              )}
            >
              {s.mic === 'on' && !s.muted ? <Mic size={18} /> : <MicOff size={18} />}
            </button>
          </Tip>
          </div>
        </div>
      </div>
    </div>
  )
}

/** Phones: both volume sliders behind one button. */
function VolumeMenu() {
  const s = useStudio()
  const second = s.replay
    ? s.listenSource === 'me'
      ? { icon: <MicVocal size={14} />, label: 'your voice', max: 2, value: s.settings.voiceVolume, set: (v: number) => studio.updateSettings({ voiceVolume: v }) }
      : s.caps?.embed ? null // (the song plays from its own video: no separate singer to turn down)
        : { icon: <UserRound size={14} />, label: 'original singer', max: 1, value: s.settings.guideVolume, set: (v: number) => studio.updateSettings({ guideVolume: v }) }
    : s.caps?.hasGuide
      ? { icon: <UserRound size={14} />, label: 'original singer', max: 1, value: s.settings.guideVolume, set: (v: number) => studio.updateSettings({ guideVolume: v }) }
      : null
  const row = (icon: ReactNode, label: string, max: number, value: number, set: (v: number) => void) => (
    <label className="flex items-center gap-2.5 px-1 py-2 text-xs text-sub min-w-0">
      <span className="shrink-0">{icon}</span>
      <span className="w-[5.5rem] shrink-0 truncate">{label}</span>
      {/* min-w-0: a slider's built-in width would otherwise push it out of the box */}
      <input type="range" min={0} max={max} step={0.01} value={value} onChange={(e) => set(Number(e.target.value))} className="flex-1 min-w-0 w-full" />
    </label>
  )
  // a phone's video player takes no volume level from a page, only mute: one switch there (your voice keeps its slider)
  const switchOnly = !!s.caps?.embed
  const on = s.settings.backingVolume > 0.01
  return (
    <Menu tip="Volume" button={on || !switchOnly ? <Volume2 size={18} /> : <VolumeX size={18} />} buttonClassName="w-9 h-10 -ml-1.5 flex items-center justify-center" label="volume">
      <MenuLabel>volume</MenuLabel>
      {switchOnly ? (
        <div className="px-1 py-2 text-xs text-sub">
          <button type="button" onClick={() => studio.updateSettings({ backingVolume: on ? 0 : 1 })}
            className="w-full flex items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-sub-alt">
            <span className="flex items-center gap-2"><Music size={14} />music</span>
            <span className={on ? 'text-main' : ''}>{on ? 'on' : 'off'}</span>
          </button>
          <p className="px-2 pt-1 text-[11px] leading-snug">{second?.label === 'your voice' ? 'For louder music, use your phone’s volume buttons; your voice has its own level below.' : 'For louder or softer, use your phone’s volume buttons.'}</p>
        </div>
      ) : row(<Music size={14} />, 'music', 1, s.settings.backingVolume, (v) => studio.updateSettings({ backingVolume: v }))}
      {second && row(second.icon, second.label, second.max, second.value, second.set)}
    </Menu>
  )
}

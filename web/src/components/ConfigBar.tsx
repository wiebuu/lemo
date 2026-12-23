import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Languages, Palette, AudioLines, AudioWaveform, Clock, Wind, Crosshair, Gauge, Minus, Plus, SlidersHorizontal, Spline, Target, Waves } from 'lucide-react'
import { LevelBars } from './LevelBars'
import { LEVELS } from './levels'
import type { LyricsScript } from '../state/persist'
import { nextTint, tintDot } from '../lib/tint'
import { studio } from '../state/studio'
import { PREVIEW } from './previews'
import { cx, Menu, MenuItem, MenuLabel, Tip, useStudio } from './ui'

const SPEEDS = [0.5, 0.75, 0.9, 1, 1.1]
/** What the analyzer can render: half speed up to 1.25×, in steps of 0.05. */
const SPEED_MIN = 0.5
const SPEED_MAX = 1.25
const SPEED_STEP = 0.05
const speedLabel = (v: number) => `${+v.toFixed(2)}×`

const DETAILS = [
  { id: 'smooth' as const, icon: Spline, tip: 'Calm lines, easiest to follow.' },
  { id: 'natural' as const, icon: Waves, tip: 'Keeps vibrato and slides.' },
  { id: 'detailed' as const, icon: AudioWaveform, tip: 'Every tiny movement.' },
]

/** A tool in the bar: its sign, and its name — under it on phones, beside it where there's room. */
export function Tool({ icon, name }: { icon: ReactNode; name: ReactNode }) {
  return (
    <span className="flex flex-col sm:flex-row items-center gap-1 sm:gap-1.5">
      <span className="h-[17px] flex items-center justify-center">{icon}</span>
      <span className="text-[10.5px] sm:text-[12.5px] leading-none whitespace-nowrap sm:hidden lg:inline">{name}</span>
    </span>
  )
}
/** Every tool the same size: a thumb's width on phones, as wide as its name on computers. */
export const TOOL = 'w-full flex items-center justify-center px-0.5 sm:px-2.5 h-12 sm:h-8 rounded-lg sm:rounded-full sm:hover:bg-bg/60'
/** …and the space it stands in */
export const TOOL_BOX = 'flex-1 sm:flex-none min-w-0'

/**
 * What you can change about the song and the test, each by name: speed, difficulty, the lyrics'
 * script and the lines' colours; the rest is behind "more".
 */
export function ConfigBar({ children }: { /** the view's own tools (text size, lyrics only), between the colours and "more" */ children?: ReactNode }) {
  const s = useStudio()
  const caps = s.caps
  const st = s.settings
  const toggleLayer = (k: keyof typeof st.layers) => studio.updateSettings({ layers: { ...st.layers, [k]: !st.layers[k] } })
  const at = Math.max(0, LEVELS.findIndex((l) => l.cents === st.toleranceCents))

  // Why a control is unavailable right now — shown on hover instead of a dead button.
  const audioWhy = s.replay ? 'Locked while you listen back.' : s.busy ? `Wait — ${s.busy}…` : undefined
  const speedWhy = audioWhy ?? (caps?.canSpeed ? undefined : 'Speed change needs a song analysed by Lemody (not a plain audio file).')

  return (
    <>
      <Menu
        tip={speedWhy ?? 'Speed — slow the song down to learn it. The pitch stays the same.'}
        disabled={!!speedWhy}
        active={s.speed !== 1}
        className={TOOL_BOX}
        buttonClassName={cx(TOOL, speedWhy && 'opacity-40')}
        button={<Tool icon={<Gauge size={16} />} name={<>{s.speed === 1 ? 'Speed' : 'Speed '}{s.speed !== 1 && <span className="tabular-nums">{speedLabel(s.speed)}</span>}</>} />}
      >
        {(close) => <SpeedPicker value={s.speed} onPick={(v) => { close(); if (v !== s.speed) studio.setVariant(v, s.transpose) }} />}
      </Menu>
      <Menu tip={`Difficulty: ${LEVELS[at].name}. Each has its own leaderboard.`} className={TOOL_BOX} buttonClassName={TOOL}
        button={<Tool icon={<LevelBars n={at + 1} />} name={<span className="capitalize">{LEVELS[at].name}</span>} />}>
        <MenuLabel>difficulty</MenuLabel>
        {LEVELS.map(({ cents, name, tip }, i) => (
          <MenuItem key={cents} icon={<LevelBars n={i + 1} />} label={name} tip={tip} preview={PREVIEW.level(cents / 4)} active={st.toleranceCents === cents}
            onClick={() => studio.updateSettings({ toleranceCents: cents })} />
        ))}
        <MenuLabel>scoring</MenuLabel>
        <MenuItem icon={<Waves size={14} />} label="melody shape" active={st.scoringMode === 'shape'} preview={PREVIEW.shapeMode}
          tip="Sing in any key — the shape of the melody counts."
          onClick={() => studio.updateSettings({ scoringMode: 'shape' })} />
        <MenuItem icon={<Crosshair size={14} />} label="exact notes" active={st.scoringMode === 'exact'} preview={PREVIEW.exactMode}
          tip="Also checks the original singer's exact notes."
          onClick={() => studio.updateSettings({ scoringMode: 'exact', layers: { ...st.layers, exact: true } })} />
      </Menu>
      <Menu tip="Lyrics script — as found, English, Hindi or Urdu" active={st.lyricsScript !== 'original'} className={TOOL_BOX} buttonClassName={TOOL}
        button={<Tool icon={<Languages size={16} />} name="Script" />}>
        {(close) => (
          <>
            <MenuLabel>show lyrics in</MenuLabel>
            {SCRIPTS.map(({ id, label, sample, tip }) => (
              <MenuItem key={id} icon={<span className="w-5 text-center text-[13px] text-text">{sample}</span>} label={label} tip={tip}
                active={st.lyricsScript === id} onClick={() => { close(); studio.updateSettings({ lyricsScript: id }) }} />
            ))}
          </>
        )}
      </Menu>
      <Tip tip="Graph line colours — press again for another pair until you like one" className={TOOL_BOX}>
        <button type="button" onClick={() => studio.updateSettings({ tint: nextTint(st.tint) })} aria-label="line colours"
          className={cx(TOOL, 'transition-colors', st.tint > 0 ? 'text-main' : 'text-sub hover:text-text')}>
          <Tool name="Colours" icon={
            <span className="relative flex">
              <Palette size={16} />
              {tintDot(st.tint) && <span className="absolute -right-1 -top-1 w-1.5 h-1.5 rounded-full" style={{ background: tintDot(st.tint)! }} />}
            </span>} />
        </button>
      </Tip>
      {children}
      <Menu tip="Headphone delay, breath marks and what the graph shows" className={TOOL_BOX} buttonClassName={TOOL} button={<Tool icon={<SlidersHorizontal size={16} />} name="More" />}>
        <MenuLabel>headphone delay</MenuLabel>
        <SyncControl />
        <MenuLabel>line detail</MenuLabel>
        <div className="flex gap-1 px-1">
          {DETAILS.map(({ id, icon: Icon, tip }) => (
            <Tip key={id} tip={tip} className="flex-1" preview={PREVIEW[id]}>
              <button type="button" onClick={() => studio.updateSettings({ lineDetail: id })}
                className={cx('w-full flex flex-col items-center gap-1 py-1.5 rounded-md text-[10px]',
                  st.lineDetail === id ? 'text-main bg-bg/60' : 'text-sub hover:text-text hover:bg-bg/40')}>
                <Icon size={14} />{id}
              </button>
            </Tip>
          ))}
        </div>
        <MenuLabel>show</MenuLabel>
        <MenuItem icon={<Spline size={14} />} label="my line, in the song's key" active={st.layers.shape} preview={PREVIEW.shapeLine}
          tip="Your line shifted onto the melody, whatever key you sing in." onClick={() => toggleLayer('shape')} />
        <MenuItem icon={<Target size={14} />} label="my line, real pitch" active={st.layers.exact} preview={PREVIEW.exactLine}
          tip="Your line exactly where you sang it." onClick={() => toggleLayer('exact')} />
        <MenuItem icon={<AudioLines size={14} />} label="loudness" active={st.layers.loudness} preview={PREVIEW.loudness}
          tip="Soft and strong parts: the original (bars) vs. you (line)." onClick={() => toggleLayer('loudness')} />
        <MenuItem icon={<Clock size={14} />} label="timing" active={st.layers.timing} preview={PREVIEW.timing}
          tip="Phrase edges, and when you came in (orange late, blue early)." onClick={() => toggleLayer('timing')} />
        <MenuItem icon={<Wind size={14} />} label="breath marks" active={st.showBreaths} preview={PREVIEW.breath}
          tip="Where to breathe, on the graph." onClick={() => studio.updateSettings({ showBreaths: !st.showBreaths })} />
        <MenuItem icon={<Plus size={14} />} label="add a breath mark here" disabled={!s.track}
          tip="At the playhead (B) — again on the same spot removes it." onClick={() => studio.addBreath()} />
      </Menu>
    </>
  )
}

const SCRIPTS: { id: LyricsScript; label: string; sample: string; tip: string }[] = [
  { id: 'original', label: 'as found', sample: '—', tip: 'Whatever script the lyrics came in.' },
  { id: 'latin', label: 'English', sample: 'abc', tip: 'Any language written in English letters, as it sounds — not translated: "tum hi ho", "kimi no namae".' },
  { id: 'deva', label: 'हिंदी', sample: 'तुम', tip: 'Devanagari script.' },
  { id: 'urdu', label: 'اردو', sample: 'تم', tip: 'Urdu (Nastaliq) script, right to left.' },
]

/**
 * Speed: a slider for any speed from 0.5× to 1.25×, and the usual ones one tap away.
 * The song is converted once you let go (not on every step of the drag).
 */
function SpeedPicker({ value, onPick }: { value: number; onPick: (v: number) => void }) {
  const [draft, setDraft] = useState(value)
  const input = useRef<HTMLInputElement>(null)
  const pick = useRef(onPick)
  useEffect(() => {
    pick.current = onPick
  })
  // the native "change" fires once, when the slider is let go (React's onChange fires on every step)
  useEffect(() => {
    const el = input.current!
    const commit = () => pick.current(+(Math.round(Number(el.value) / SPEED_STEP) * SPEED_STEP).toFixed(2))
    el.addEventListener('change', commit)
    return () => el.removeEventListener('change', commit)
  }, [])
  const pct = ((draft - SPEED_MIN) / (SPEED_MAX - SPEED_MIN)) * 100
  return (
    <div>
      <MenuLabel>speed · the pitch stays the same</MenuLabel>
      <div className="flex items-baseline justify-center gap-1 pt-1 pb-2">
        <span className="text-2xl font-medium tabular-nums text-text">{+draft.toFixed(2)}</span>
        <span className="text-sm text-sub">×</span>
      </div>
      <div className="px-1">
        <input type="range" min={SPEED_MIN} max={SPEED_MAX} step={SPEED_STEP} value={draft} aria-label="speed"
          className="speed-range w-full" style={{ '--fill': `${pct}%` } as CSSProperties}
          ref={input} onChange={(e) => setDraft(Number(e.target.value))} />
        <div className="flex justify-between text-[10px] text-sub/70 tabular-nums -mt-0.5">
          <span>{speedLabel(SPEED_MIN)}</span><span>{speedLabel(SPEED_MAX)}</span>
        </div>
      </div>
      <div className="flex gap-1 px-1 mt-2">
        {SPEEDS.map((v) => (
          <button key={v} type="button" onClick={() => onPick(v)}
            className={cx('flex-1 h-7 rounded-md text-[11px] tabular-nums transition-colors',
              v === value ? 'bg-main text-bg' : 'text-sub hover:text-text hover:bg-bg/40')}>
            {speedLabel(v)}
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * Headphone delay: moves the graph a little later than the audio so the melody
 * lines up with what you hear (wireless headphones add delay) and with your voice.
 */
function SyncControl() {
  const s = useStudio()
  const manual = s.settings.latencyMs
  const ms = Math.round(studio.latencySec * 1000)
  const step = (d: number) => studio.setHeadphoneDelay(ms + d)
  return (
    <Tip tip="If your line always trails the melody, add delay. Wired headphones: ~20–50 ms. Bluetooth: ~150–300 ms." preview={PREVIEW.delay}>
      <div className="flex items-center gap-1 px-1 w-full">
        <button type="button" onClick={() => step(-20)} className="w-8 h-7 rounded-md text-sub hover:text-text hover:bg-bg/40" aria-label="less delay"><Minus size={13} className="mx-auto" /></button>
        <span className="flex-1 text-center text-xs tabular-nums text-text">{ms} ms</span>
        <button type="button" onClick={() => step(20)} className="w-8 h-7 rounded-md text-sub hover:text-text hover:bg-bg/40" aria-label="more delay"><Plus size={13} className="mx-auto" /></button>
        <button type="button" onClick={() => studio.setHeadphoneDelay(null)}
          className={cx('px-2 h-7 rounded-md text-[11px]', manual === null ? 'text-main bg-bg/60' : 'text-sub hover:text-text hover:bg-bg/40')}>auto</button>
      </div>
    </Tip>
  )
}

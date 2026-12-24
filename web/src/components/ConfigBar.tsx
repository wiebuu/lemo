import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { AudioLines, Captions, ChartSpline, Clock, Crosshair, Gauge, Minus, Palette, PencilLine, Plus, SlidersHorizontal, Spline, Target, Waves, Wind } from 'lucide-react'
import { LevelBars } from './LevelBars'
import { LEVELS } from './levels'
import type { LyricsScript } from '../state/persist'
import { nextTint, tintDot } from '../lib/tint'
import { studio } from '../state/studio'
import { PREVIEW } from './previews'
import { DjIcon } from './DjIcon'
import { LyricsSize } from './ViewControls'
import { cx, Menu, MenuItem, MenuLabel, Tip, usePhone, useStudio } from './ui'

const SPEEDS = [0.5, 0.75, 0.9, 1, 1.1]
/** What the analyzer can render: half speed up to 1.25×, in steps of 0.05. */
const SPEED_MIN = 0.5
const SPEED_MAX = 1.25
const SPEED_STEP = 0.05
const speedLabel = (v: number) => `${+v.toFixed(2)}×`

/** A tool in the bar: its sign, and its name — under it on phones, beside it where there's room. */
function Tool({ icon, name }: { icon: ReactNode; name: ReactNode }) {
  return (
    <span className="flex flex-col sm:flex-row items-center gap-1.5">
      <span className="h-[17px] flex items-center justify-center">{icon}</span>
      <span className="text-[11px] sm:text-[13px] font-medium leading-none whitespace-nowrap first-letter:uppercase">{name}</span>
    </span>
  )
}
/** Every tool the same size: a thumb's width on phones, as wide as its name on computers. */
const TOOL = 'w-full flex items-center justify-center px-0.5 sm:px-3 h-12 sm:h-9 short:h-8 rounded-xl sm:rounded-full sm:hover:bg-bg/60'
/** …and the space it stands in */
const TOOL_BOX = 'flex-1 sm:flex-none min-w-0'

/** What you can change before singing, each by name: speed, difficulty, the lyrics, the lines' colours; the rest is under More. */
export function ConfigBar({ onFix }: { /** open "fix the lyrics" */ onFix: () => void }) {
  const s = useStudio()
  const phone = usePhone()
  const caps = s.caps
  const st = s.settings
  const toggleLayer = (k: keyof typeof st.layers) => studio.updateSettings({ layers: { ...st.layers, [k]: !st.layers[k] } })
  const at = Math.max(0, LEVELS.findIndex((l) => l.cents === st.toleranceCents))

  // Why a control is unavailable right now — shown on hover instead of a dead button.
  const audioWhy = s.replay ? 'Locked while you listen back.' : s.busy ? 'One moment…' : undefined
  const speedWhy = audioWhy ?? (caps?.canSpeed ? undefined : 'This song can’t be slowed down.')

  return (
    <>
      <Menu
        tip={speedWhy ?? 'Slow the song down to learn it'}
        disabled={!!speedWhy}
        active={s.speed !== 1}
        className={TOOL_BOX}
        buttonClassName={cx(TOOL, speedWhy && 'opacity-40')}
        button={<Tool icon={<Gauge size={16} />} name={s.speed === 1 ? 'Speed' : <span className="tabular-nums">{speedLabel(s.speed)}</span>} />}
      >
        {(close) => <SpeedPicker value={s.speed} onPick={(v) => { close(); if (v !== s.speed) studio.setVariant(v, s.transpose) }} />}
      </Menu>
      <Menu tip="Difficulty" className={TOOL_BOX} buttonClassName={TOOL}
        button={<Tool icon={<LevelBars n={at + 1} />} name={<span className="capitalize">{LEVELS[at].name}</span>} />}>
        <MenuLabel>Difficulty</MenuLabel>
        {LEVELS.map(({ cents, name, note }, i) => (
          <MenuItem key={cents} icon={<LevelBars n={i + 1} />} label={name} note={note} preview={PREVIEW.level(cents / 4)} active={st.toleranceCents === cents}
            onClick={() => studio.updateSettings({ toleranceCents: cents })} />
        ))}
        <MenuLabel>Scoring</MenuLabel>
        <MenuItem icon={<Waves size={15} />} label="Melody shape" note="Sing in any key" active={st.scoringMode === 'shape'} preview={PREVIEW.shapeMode}
          onClick={() => studio.updateSettings({ scoringMode: 'shape' })} />
        <MenuItem icon={<Crosshair size={15} />} label="Exact notes" note="The original singer’s key counts" active={st.scoringMode === 'exact'} preview={PREVIEW.exactMode}
          onClick={() => studio.updateSettings({ scoringMode: 'exact', layers: { ...st.layers, exact: true } })} />
      </Menu>
      <Menu tip="Script, size and lyrics only" active={st.lyricsScript !== 'original'} className={TOOL_BOX} buttonClassName={TOOL}
        button={<Tool icon={<Captions size={17} />} name="Lyrics" />}>
        {(close) => <LyricsMenu close={close} onFix={onFix} />}
      </Menu>
      {st.lyricsOnly ? (
        <Tip tip="Show the graph again" className={TOOL_BOX}>
          <button type="button" onClick={() => studio.updateSettings({ lyricsOnly: false })} aria-label="show the graph" className={cx(TOOL, 'text-sub hover:text-text')}>
            <Tool name="Graph" icon={<ChartSpline size={16} />} />
          </button>
        </Tip>
      ) : (
        <Tip tip="Change the colours of the lines" className={TOOL_BOX}>
          <button type="button" onClick={() => studio.updateSettings({ tint: nextTint(st.tint) })} aria-label="line colours" className={cx(TOOL, 'text-sub hover:text-text')}>
            <Tool name="Colours" icon={
              <span className="relative flex">
                <Palette size={16} />
                {tintDot(st.tint) && <span className="absolute -right-1 -top-1 w-1.5 h-1.5 rounded-full" style={{ background: tintDot(st.tint)! }} />}
              </span>} />
          </button>
        </Tip>
      )}
      <Menu tip="Voice delay and what the graph shows" className={TOOL_BOX} buttonClassName={TOOL} button={<Tool icon={<SlidersHorizontal size={16} />} name="More" />}>
        <MenuLabel>Voice delay</MenuLabel>
        <SyncControl />
        <MenuLabel>Lines</MenuLabel>
        <Segments value={st.lineDetail} onPick={(lineDetail) => studio.updateSettings({ lineDetail })}
          options={[{ value: 'smooth', label: 'Smooth' }, { value: 'natural', label: 'Natural' }, { value: 'detailed', label: 'Detailed' }]} />
        <MenuLabel>Show on the graph</MenuLabel>
        <MenuItem icon={<Spline size={15} />} label="My voice, on the melody" active={st.layers.shape} preview={PREVIEW.shapeLine}
          tip="Your line moved onto the melody, whatever key you sing in." onClick={() => toggleLayer('shape')} />
        <MenuItem icon={<Target size={15} />} label="My voice, real pitch" active={st.layers.exact} preview={PREVIEW.exactLine}
          tip="Your line exactly where you sang it." onClick={() => toggleLayer('exact')} />
        <MenuItem icon={<AudioLines size={15} />} label="Loudness" active={st.layers.loudness} preview={PREVIEW.loudness}
          tip="Soft and strong parts: the original (bars) and you (line)." onClick={() => toggleLayer('loudness')} />
        <MenuItem icon={<Clock size={15} />} label="Timing" active={st.layers.timing} preview={PREVIEW.timing}
          tip="When you came in: orange is late, blue is early." onClick={() => toggleLayer('timing')} />
        <MenuItem icon={<Wind size={15} />} label="Breath marks" active={st.showBreaths} preview={PREVIEW.breath}
          tip="Where to breathe. Press B to add one where you are." onClick={() => studio.updateSettings({ showBreaths: !st.showBreaths })} />
        {!phone && (
          <MenuItem icon={<DjIcon on={st.disco} beating={!s.playing} size={17} />} label="Disco lights" active={st.disco}
            onClick={() => studio.updateSettings({ disco: !st.disco })} />
        )}
      </Menu>
    </>
  )
}

/** One choice out of a few short ones, side by side. */
function Segments<T extends string>({ value, options, onPick }: { value: T; options: { value: T; label: string }[]; onPick: (v: T) => void }) {
  return (
    <div className="flex gap-0.5 rounded-lg bg-sub-alt p-0.5">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onPick(o.value)}
          className={cx('flex-1 min-w-0 h-8 rounded-md text-[12.5px] whitespace-nowrap transition-colors', o.value === value ? 'bg-bg text-text font-medium' : 'text-sub hover:text-text')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Everything about the lyrics: their size and script, lyrics on their own, and putting wrong ones right. */
function LyricsMenu({ close, onFix }: { close: () => void; onFix: () => void }) {
  const st = useStudio().settings
  return (
    <>
      <MenuLabel>Size</MenuLabel>
      <LyricsSize />
      <MenuLabel>Script</MenuLabel>
      <Segments<LyricsScript> value={st.lyricsScript} onPick={(lyricsScript) => studio.updateSettings({ lyricsScript })}
        options={[{ value: 'original', label: 'Original' }, { value: 'latin', label: 'ABC' }, { value: 'deva', label: 'हिंदी' }, { value: 'urdu', label: 'اردو' }]} />
      <div className="h-2" />
      <MenuItem icon={<Captions size={16} />} label="Lyrics only" active={st.lyricsOnly} onClick={() => { close(); studio.updateSettings({ lyricsOnly: !st.lyricsOnly }) }} />
      <MenuItem icon={<PencilLine size={15} />} label="Fix wrong lyrics" onClick={() => { close(); onFix() }} />
    </>
  )
}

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
      <MenuLabel>Speed (the key stays the same)</MenuLabel>
      <div className="flex items-baseline justify-center gap-1 pt-1 pb-2">
        <span className="text-2xl font-medium tabular-nums text-text">{+draft.toFixed(2)}</span>
        <span className="text-sm text-sub">×</span>
      </div>
      <div className="px-1">
        <input type="range" min={SPEED_MIN} max={SPEED_MAX} step={SPEED_STEP} value={draft} aria-label="speed"
          className="speed-range w-full" style={{ '--fill': `${pct}%` } as CSSProperties}
          ref={input} onChange={(e) => setDraft(Number(e.target.value))} />
      </div>
      <div className="flex gap-1 px-1 mt-2">
        {SPEEDS.map((v) => (
          <button key={v} type="button" onClick={() => onPick(v)}
            className={cx('flex-1 h-9 rounded-lg text-[12.5px] tabular-nums transition-colors',
              v === value ? 'bg-sub-alt text-text font-medium' : 'text-sub hover:text-text hover:bg-sub-alt')}>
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
    <Tip tip="If your line always trails the melody, add delay. Bluetooth headphones need about 150–300 ms." preview={PREVIEW.delay}>
      <div className="flex items-center gap-1 px-1 w-full">
        <button type="button" onClick={() => step(-20)} className="w-9 h-9 rounded-lg text-sub hover:text-text hover:bg-sub-alt" aria-label="less delay"><Minus size={13} className="mx-auto" /></button>
        <span className="flex-1 text-center text-[13px] tabular-nums text-text">{ms} ms</span>
        <button type="button" onClick={() => step(20)} className="w-9 h-9 rounded-lg text-sub hover:text-text hover:bg-sub-alt" aria-label="more delay"><Plus size={13} className="mx-auto" /></button>
        <button type="button" onClick={() => studio.setHeadphoneDelay(null)}
          className={cx('px-3 h-9 rounded-lg text-[12.5px]', manual === null ? 'text-text font-medium bg-sub-alt' : 'text-sub hover:text-text hover:bg-sub-alt')}>Auto</button>
      </div>
    </Tip>
  )
}

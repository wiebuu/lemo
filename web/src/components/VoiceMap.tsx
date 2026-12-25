// The six voice types on a piano, from C2 to C6: what each usually reaches and, once you've
// taken the test, where yours lies on the keys.

import { useMemo } from 'react'
import { midiToNoteName } from '../lib/music'
import { VOICE_TYPES, voiceType, type VoiceRange } from '../lib/voice'
import { cx } from './ui'

const [LOW, HIGH] = [36, 84] // C2 … C6
/** The usual range of each type (trained choir singers; everyone's own differs a little). */
const USUAL: Record<(typeof VOICE_TYPES)[number]['id'], [number, number]> = { bass: [40, 64], baritone: [43, 67], tenor: [48, 72], alto: [53, 77], mezzo: [57, 81], soprano: [60, 84] }

const BLACK = new Set([1, 3, 6, 8, 10])
const isBlack = (m: number) => BLACK.has(((m % 12) + 12) % 12)
const WHITES = Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i).filter((m) => !isBlack(m))
const W = 100 / WHITES.length
/** The left edge and width of a note's key, in % of the keyboard. */
function keyAt(m: number): { left: number; width: number } {
  const at = Math.max(LOW, Math.min(HIGH, Math.round(m)))
  const before = WHITES.filter((w) => w < at).length
  return isBlack(at) ? { left: before * W - W * 0.31, width: W * 0.62 } : { left: before * W, width: W }
}
const span = (low: number, high: number) => {
  const [a, b] = [keyAt(low), keyAt(high)]
  return { left: `${a.left}%`, width: `${b.left + b.width - a.left}%` }
}

export function VoiceMap({ v }: { v?: VoiceRange | null }) {
  const mine = v ? voiceType(v).id : null
  const keys = useMemo(() => Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i), [])
  const on = (m: number) => !!v && m >= v.low && m <= v.high
  return (
    <div className="grid grid-cols-[6.4rem_minmax(0,1fr)] sm:grid-cols-[8rem_minmax(0,1fr)] gap-x-2 text-[12.5px] sm:text-[13.5px]">
      {VOICE_TYPES.map((t) => (
        <div key={t.id} className="contents">
          <span className={cx('h-8 sm:h-9 flex items-center truncate', mine === t.id ? 'text-text font-semibold' : 'text-sub')}>{t.name}</span>
          <span className="relative h-8 sm:h-9">
            <span className={cx('absolute top-1/2 -translate-y-1/2 h-2 rounded-full', mine === t.id ? 'bg-main/60' : v ? 'bg-line' : 'bg-main/30')} style={span(...USUAL[t.id])} />
          </span>
        </div>
      ))}
      <span className={cx('flex items-center', v ? 'text-main font-semibold' : 'text-sub')}>{v ? 'You' : ''}</span>
      <div className="mt-2">
        <div className="relative h-14 sm:h-[4.5rem]" role="img" aria-label={v ? `Your voice: ${midiToNoteName(v.low)} to ${midiToNoteName(v.high)}` : 'Piano keys from C2 to C6'}>
          {keys.filter((m) => !isBlack(m)).map((m) => (
            <span key={m} className="absolute inset-y-0 px-[0.5px]" style={{ left: `${keyAt(m).left}%`, width: `${W}%` }}>
              <span className={cx('block h-full rounded-b-[3px]', on(m) ? 'bg-main' : 'bg-line')} />
            </span>
          ))}
          {keys.filter(isBlack).map((m) => (
            <span key={m} className="absolute top-0 h-[60%] rounded-b-[2px] border-x border-b border-bg/80"
              style={{ left: `${keyAt(m).left}%`, width: `${keyAt(m).width}%`, background: on(m) ? 'color-mix(in srgb, var(--main) 55%, var(--bg))' : 'var(--bg)' }} />
          ))}
        </div>
        <div className="relative h-5 mt-1 text-[11px] text-sub">
          {[36, 48, 60, 72, 84].map((m) => (
            <span key={m} className={cx('absolute', m === HIGH && 'right-0')} style={m === HIGH ? undefined : { left: `${keyAt(m).left}%` }}>{midiToNoteName(m)}</span>
          ))}
        </div>
      </div>
    </div>
  )
}

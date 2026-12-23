import { SignalHigh, SignalLow, SignalMedium } from 'lucide-react'

/** How close counts as "on the line". Beginners see levels, not cents. */
export const LEVELS = [
  { cents: 100, icon: SignalLow, name: 'easy', tip: 'Within one piano key counts as on the line.', rule: 'within one piano key' },
  { cents: 50, icon: SignalMedium, name: 'normal', tip: 'Within half a piano key.', rule: 'within half a key' },
  { cents: 25, icon: SignalHigh, name: 'strict', tip: 'Within a quarter of a piano key.', rule: 'within a quarter of a key' },
]

/** The level (and today's top board) a take sung with this tolerance belongs to: the same sums as the server's. */
export const levelOf = (cents: number | null | undefined) => {
  const c = cents ?? 50
  return c > 75 ? 100 : c < 38 ? 25 : 50
}

export const levelName = (cents: number | null | undefined) => LEVELS.find((l) => l.cents === levelOf(cents))!.name

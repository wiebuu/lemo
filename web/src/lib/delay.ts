// Telling a steady delay (headphones: Bluetooth adds 150–300 ms) from a singer who is
// merely a little late. The lag between your line and the music is measured every few
// seconds while you sing; only the same big lag, several times in a row, counts.

import { median } from './music'

/** A delay this big (ms) can be offered as a fix while singing; smaller ones wait for the end of the test. */
export const DELAY_HINT_MS = 110
/** How alike three checks must be (ms apart at most). */
const SPREAD_MS = 60

/**
 * The delay (ms, + = you are behind the music, to 10 ms) when the last three checks agree,
 * all the same way and all big; otherwise null.
 */
export function steadyDelay(seen: number[]): number | null {
  const last = seen.slice(-3)
  if (last.length < 3) return null
  if (Math.max(...last) - Math.min(...last) > SPREAD_MS) return null
  if (!last.every((x) => Math.sign(x) === Math.sign(last[0]) && Math.abs(x) >= DELAY_HINT_MS)) return null
  return Math.round(median(last) / 10) * 10
}

import { cx } from './ui'

/** How hard a difficulty is: one, two or three bars. */
export function LevelBars({ n, muted }: { n: number; muted?: boolean }) {
  return (
    <span className={cx('shrink-0 inline-flex items-end gap-[2px] h-3', muted && 'opacity-60')} aria-hidden>
      {[5, 8.5, 12].map((h, i) => (
        <span key={h} className={cx('w-[3px] rounded-full bg-current', i >= n && 'opacity-25')} style={{ height: h }} />
      ))}
    </span>
  )
}

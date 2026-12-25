// The building blocks of Lemody's pages, so they all look like one place: the heading, a panel
// for each subject, a number with its label, and a small pill button.

import type { ReactNode } from 'react'
import { cx, InfoTip } from '../components/ui'

/** A page's name, one line about it, and what you can do there (on the right on wide screens). */
export function PageHead({ title, text, children }: { title: ReactNode; text?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-5 sm:mb-8 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3.5 sm:gap-8">
      <div className="min-w-0">
        <h1 className="text-[27px] sm:text-[36px] font-semibold tracking-[-0.035em] leading-[1.08] text-text">{title}</h1>
        {text && <p className="mt-1.5 max-w-xl text-[14px] sm:text-[15px] leading-relaxed text-sub">{text}</p>}
      </div>
      {children && <div className="shrink-0">{children}</div>}
    </header>
  )
}

/** One subject on a page: its name, a note on the right, and what it shows. */
export function Panel({ title, note, info, className, children }: { title?: ReactNode; note?: ReactNode; info?: string; className?: string; children: ReactNode }) {
  return (
    <section className={cx('min-w-0 rounded-2xl bg-sub-alt/50 p-4 sm:p-5', className)}>
      {title && (
        <div className="mb-3.5 flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-1 text-[15px] font-semibold tracking-tight text-text whitespace-nowrap">
            {title}
            {info && <InfoTip>{info}</InfoTip>}
          </h2>
          {note && <span className="min-w-0 truncate text-[12px] text-sub">{note}</span>}
        </div>
      )}
      {children}
    </section>
  )
}

/** A number that matters, with its name above and a little more below. */
export function Tile({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl bg-sub-alt/50 px-4 py-3.5 sm:px-5 sm:py-4">
      <div className="truncate text-[12.5px] text-sub">{label}</div>
      <div className="mt-1 truncate text-[21px] sm:text-[27px] font-semibold tracking-tight leading-tight text-text tabular-nums">{value}</div>
      <div className="mt-0.5 min-h-[1.1rem] truncate text-[12px] text-sub tabular-nums">{sub}</div>
    </div>
  )
}

/** A quiet pill: a second thing to do. */
export const PILL = 'h-9 px-4 rounded-full bg-sub-alt text-[13px] font-medium text-text hover:bg-line active:scale-[.98] transition-all inline-flex items-center justify-center gap-1.5 whitespace-nowrap'
/** The one main thing to do on a page. */
export const PRIMARY = 'h-11 px-6 rounded-full bg-main text-bg text-[14.5px] font-semibold hover:opacity-90 active:scale-[.98] transition-all inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60'
/** Two columns on a computer: the main one and a side one. On phones the panels stack in their `order-…`. */
export const COLUMNS = 'flex flex-col gap-3 sm:gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_336px] lg:items-start'
export const COLUMN = 'contents lg:flex lg:flex-col lg:gap-4 lg:min-w-0'

// The singing course on your profile: how far you are, your stars, your Note run level,
// and the practice you've put in — with the way back in.

import { useEffect, useState } from 'react'
import { ArrowRight, Star } from 'lucide-react'
import { cx, InfoTip } from '../components/ui'
import { go } from '../pages/router'
import { syncCourseNow } from '../state/cloud'
import { LESSONS, UNITS, isOpen, lessonTitle } from './course'
import { openLevel } from './game'
import { COURSE_LOADED, dayKey, loadProgress, practiceStreak } from './progress'

const spent = (s: number) => {
  const m = Math.round(s / 60)
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`
}

export function CourseStats() {
  const [p, setP] = useState(loadProgress)
  useEffect(() => {
    const reload = () => setP(loadProgress())
    window.addEventListener(COURSE_LOADED, reload)
    syncCourseNow() // what you did on another device
    return () => window.removeEventListener(COURSE_LOADED, reload)
  }, [])

  const done = LESSONS.filter((l) => p.best[l.id]).length
  const stars = LESSONS.reduce((a, l) => a + (p.best[l.id]?.stars ?? 0), 0)
  const seconds = Object.values(p.log ?? {}).reduce((a, x) => a + x.sec, 0)
  const streak = practiceStreak(p.log)
  const level = openLevel(p.game?.best)
  const next = LESSONS.findIndex((l, i) => !p.best[l.id] && isOpen(p.best, i))
  const started = done > 0 || seconds > 0 || (p.game?.plays ?? 0) > 0
  // the last two weeks, a bar a day
  const days = Array.from({ length: 14 }, (_, k) => {
    const d = new Date()
    d.setDate(d.getDate() - (13 - k))
    return { key: dayKey(d), sec: p.log?.[dayKey(d)]?.sec ?? 0, name: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) }
  })
  const most = Math.max(600, ...days.map((d) => d.sec))

  const stats: [string, string][] = [
    ['lessons', `${done}/${LESSONS.length}`],
    ['stars', `${stars}/${LESSONS.length * 3}`],
    ['note run', `level ${level}`],
    ['practised', seconds ? spent(seconds) : '–'],
  ]

  return (
    <section className="mt-5 sm:mt-7">
      <div className="flex items-center gap-1 mb-2 uppercase tracking-wider text-[9.5px] sm:text-[11px] text-sub">
        singing course
        <InfoTip>Your lessons, stars and practice. Only you see this.</InfoTip>
        {streak > 0 && <span className="ml-auto normal-case tracking-normal text-[10.5px] sm:text-xs">{streak} {streak === 1 ? 'day' : 'days'} in a row</span>}
      </div>
      <div className="rounded-xl bg-sub-alt/40 px-3 sm:px-4 py-3">
        <div className="grid grid-cols-4 gap-2">
          {stats.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <div className="text-[9px] sm:text-[10.5px] uppercase tracking-wider text-sub truncate">{label}</div>
              <div className="text-text text-[13px] sm:text-lg font-medium tabular-nums leading-tight mt-0.5 whitespace-nowrap">{value}</div>
            </div>
          ))}
        </div>

        {/* a block per unit, filled by the stars earned in it */}
        <div className="mt-3 flex gap-1" role="img" aria-label={`${stars} stars of ${LESSONS.length * 3}`}>
          {UNITS.map((u) => {
            const got = u.lessons.reduce((a, l) => a + (p.best[l.id]?.stars ?? 0), 0)
            return (
              <div key={u.title} title={`${u.title}: ${got} of ${u.lessons.length * 3} stars`} className="h-1.5 rounded-full bg-line overflow-hidden" style={{ flex: u.lessons.length }}>
                <div className="h-full bg-main rounded-full" style={{ width: `${(got / (u.lessons.length * 3)) * 100}%` }} />
              </div>
            )
          })}
        </div>

        {seconds > 0 && (
          <>
            <div className="mt-3 flex items-end gap-[3px] h-8">
              {days.map((d) => (
                <div key={d.key} title={`${d.name} · ${d.sec ? spent(d.sec) : 'no practice'}`}
                  className={cx('flex-1 rounded-sm', d.sec ? 'bg-main/70' : 'bg-line')} style={{ height: d.sec ? `${Math.max(14, (d.sec / most) * 100)}%` : 2 }} />
              ))}
            </div>
            <div className="mt-1 text-[10px] text-sub">last 14 days of practice</div>
          </>
        )}

        <a href="/practice" onClick={go} className="mt-3 flex items-center gap-2 border-t border-line pt-2.5 text-[12px] sm:text-[13px] text-text hover:text-main transition-colors">
          <Star size={12} className="fill-current text-main shrink-0" />
          <span className="min-w-0 truncate">
            {!started ? 'Start the singing course' : next >= 0 ? `Next: lesson ${next + 1} · ${lessonTitle(LESSONS[next], p.notation, p.home)}` : done === LESSONS.length ? 'Course done — chase three stars, or play Note run' : 'Earn two stars to open the next unit'}
          </span>
          <ArrowRight size={14} className="ml-auto shrink-0" />
        </a>
      </div>
    </section>
  )
}

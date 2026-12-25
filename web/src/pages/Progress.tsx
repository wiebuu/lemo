// Your progress, from your own finished tests: this week against last, which skills are
// growing and which hold you back (with what to practise), each song you've come back to,
// and songs at the right level to sing next. All worked out here from the profile's history.

import { useEffect, useMemo, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import { analyzer, localDay, type CatalogItem, type HistoryTest } from '../api/analyzer'
import { nextLevel, skillRows, songsAgain, thisWeek, type Levels } from '../lib/progress'
import { tidyTitle } from '../lib/titles'
import type { MetricKey } from '../lib/types'
import { studio } from '../state/studio'
import { Cover } from '../components/Cover'
import { cx } from '../components/ui'
import { go, navigate } from './router'
import { Panel } from './parts'

/** The skills, named as on the results. */
const SKILL: Record<MetricKey, string> = { shape: 'Melody', harmony: 'In key', rhythm: 'Rhythm', tone: 'Tone', attack: 'Attack', stability: 'Steady', dynamics: 'Dynamics', exact: 'Exact pitch' }

const pct0 = (v: number) => `${Math.round(v * 100)}%`
export const openSong = (id: string) => {
  navigate('/')
  void studio.loadAnalyzed(id)
}

/** ↗ 4 · ↘ 2 · the same */
function Change({ d }: { d: number | null }) {
  if (d == null) return null
  const n = Math.round(d * 100)
  const Icon = n > 0 ? ArrowUpRight : n < 0 ? ArrowDownRight : Minus
  return (
    <span className={cx('inline-flex items-center gap-0.5 text-[12px] tabular-nums', n > 0 ? 'text-main' : 'text-sub')} title={n === 0 ? 'No change' : `${n > 0 ? 'Up' : 'Down'} ${Math.abs(n)} points`}>
      <Icon size={12} />{n !== 0 && Math.abs(n)}
    </span>
  )
}

/** This week against last week: tests, time and average score. */
export function ThisWeek({ history, className }: { history: HistoryTest[]; className?: string }) {
  const w = useMemo(() => thisWeek(history, new Date(), localDay), [history])
  if (!w.now.tests && !w.before.tests) return null
  const more = (a: number, b: number) => (b ? `${a >= b ? '+' : '−'}${Math.abs(a - b)}` : '')
  const rows: [string, string, React.ReactNode][] = [
    ['Tests', String(w.now.tests), more(w.now.tests, w.before.tests)],
    ['Minutes', String(w.now.minutes), more(w.now.minutes, w.before.minutes)],
    ['Average', w.now.score != null ? pct0(w.now.score) : '–', w.now.score != null && w.before.score != null ? <Change d={w.now.score - w.before.score} /> : ''],
  ]
  return (
    <Panel title="This week" note={w.before.tests ? 'Against last week' : undefined} className={className}>
      <div className="grid grid-cols-3 gap-3">
        {rows.map(([label, value, change]) => (
          <div key={label} className="min-w-0">
            <div className="text-[12px] text-sub">{label}</div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-[19px] font-semibold tracking-tight text-text tabular-nums leading-tight">{value}</span>
              <span className="text-[12px] text-sub tabular-nums">{change}</span>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  )
}

/** What to practise when a skill is your weakest. */
const HELP: Record<MetricKey, { tip: string; href: string; read: string }> = {
  shape: { tip: 'Loop one phrase at 0.75× and follow the line note by note before you sing the whole song.', href: '/guides/why-you-sing-flat-or-sharp', read: 'Why you sing flat or sharp' },
  harmony: { tip: 'Turn the music down a little so you hear yourself, and hum each line before you sing it.', href: '/guides/why-you-sing-flat-or-sharp', read: 'Why you sing flat or sharp' },
  exact: { tip: 'Check the key first: lower it until the highest line is easy, then aim for the centre of each note.', href: '/guides/choose-the-right-key', read: 'Choose the right key' },
  stability: { tip: 'Breathe low before a long note and keep the air steady to its end.', href: '/guides/how-to-hold-a-long-note', read: 'Hold a long note' },
  rhythm: { tip: 'Tap the beat with your foot and start each word on it, not after the singer.', href: '/guides/karaoke-tips', read: 'Karaoke tips' },
  dynamics: { tip: 'Follow the loudness under the graph: get softer and louder where the singer does.', href: '/guides/breathing-for-singing', read: 'Breathing for singing' },
  tone: { tip: 'Warm up for five minutes and sing at a comfortable volume. A strained voice loses its clarity.', href: '/guides/how-to-warm-up-your-voice', read: 'The 5-minute warm-up' },
  attack: { tip: 'Land on each note instead of sliding into it, above all on the big jumps.', href: '/guides/why-you-sing-flat-or-sharp', read: 'Why you slide into notes' },
}

const WORK_ON: Record<MetricKey, string> = { shape: 'Work on the melody.', harmony: 'Work on staying in key.', rhythm: 'Work on your rhythm.', tone: 'Work on your tone.', attack: 'Work on hitting notes cleanly.', stability: 'Work on holding notes steady.', dynamics: 'Work on dynamics.', exact: 'Work on exact pitch.' }

/** Each skill: your recent average, how it moved since the tests before, and what to work on. */
export function Skills({ history, className }: { history: HistoryTest[]; className?: string }) {
  const rows = useMemo(() => skillRows(history, Object.keys(SKILL) as MetricKey[]), [history])
  if (rows.length < 2) return null
  const weakest = [...rows].sort((a, b) => a.now - b.now)[0]
  const help = HELP[weakest.k]
  return (
    <Panel title="Skills" info="Your average on each skill over your last 15 tests, and how it moved since the 15 before." className={className}>
      <div className="grid gap-2.5">
        {rows.map((r) => (
          <div key={r.k} className="grid grid-cols-[5.25rem_minmax(0,1fr)_2.75rem_1.9rem] sm:grid-cols-[6rem_minmax(0,1fr)_3rem_2.25rem] items-center gap-2.5 text-[13px]">
            <span className={cx('truncate', r.k === weakest.k ? 'text-text font-medium' : 'text-sub')}>{SKILL[r.k]}</span>
            <span className="h-1.5 rounded-full bg-line overflow-hidden">
              <span className={cx('block h-full rounded-full', r.k === weakest.k ? 'bg-sharp' : 'bg-main/80')} style={{ width: `${Math.max(2, Math.min(100, r.now * 100))}%` }} />
            </span>
            <span className="text-right tabular-nums text-text">{pct0(r.now)}</span>
            <span className="text-right"><Change d={r.then == null ? null : r.now - r.then} /></span>
          </div>
        ))}
      </div>
      <div className="mt-4 border-t border-line pt-3.5 text-[13px] leading-relaxed text-sub">
        <span className="text-text font-medium">{WORK_ON[weakest.k]}</span> {help.tip}{' '}
        <a href={help.href} onClick={go} className="text-main hover:underline underline-offset-4 whitespace-nowrap">{help.read}</a>
      </div>
    </Panel>
  )
}

/** A small line of a song's scores, oldest to newest. */
function Spark({ values }: { values: number[] }) {
  const w = 72
  const h = 20
  const lo = Math.min(...values) - 0.02
  const hi = Math.max(...values) + 0.02
  const pts = values.map((v, i) => [(i / Math.max(1, values.length - 1)) * w, h - ((v - lo) / Math.max(0.01, hi - lo)) * h] as const)
  const end = pts[pts.length - 1]
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0 overflow-visible" aria-hidden="true">
      <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--main)" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={end[0]} cy={end[1]} r="2.5" fill="var(--main)" />
    </svg>
  )
}

/** Songs you've tested more than once: first score, latest, and the way between. */
export function SongProgress({ history, className }: { history: HistoryTest[]; className?: string }) {
  const songs = useMemo(() => songsAgain(history).slice(0, 5), [history])
  if (!songs.length) return null
  return (
    <Panel title="Songs you’re working on" info="Songs you’ve finished at least twice: your first score and your latest." className={className}>
      <ul className="-mx-2">
        {songs.map((s) => {
          const t = tidyTitle(s.title ?? '', s.artist ?? '')
          return (
            <li key={s.id}>
              <button type="button" onClick={() => openSong(s.id)}
                className="w-full flex items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-sub-alt transition-colors">
                <Cover id={s.id} className="w-10 shrink-0 rounded-lg" />
                <span className="flex-1 min-w-0">
                  <span className="block truncate text-[14px] text-text">{t.title || 'A song'}</span>
                  <span className="block truncate text-[12px] text-sub">{s.tries} tests, best {pct0(s.best)}</span>
                </span>
                <span className="hidden sm:block"><Spark values={s.values} /></span>
                <span className="shrink-0 text-right text-[13px] tabular-nums text-sub sm:w-24">{pct0(s.first)} <span aria-hidden>→</span> <span className="text-text font-medium">{pct0(s.last)}</span></span>
              </button>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

/** [level 1–5, lowest note, highest note] per song, measured when the site is built (scripts/seo-pages.mjs). */
let levelsLoad: Promise<Levels> | null = null
const loadLevels = () => (levelsLoad ??= fetch('/song-levels.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})))
const LEVEL_WORDS = ['easy', 'fairly easy', 'medium', 'challenging', 'hard']

/** Songs at the right level for you that you haven't sung yet, in the languages you sing in. */
export function NextSongs({ history, className }: { history: HistoryTest[]; className?: string }) {
  const [data, setData] = useState<{ levels: Levels; catalog: CatalogItem[] } | null>(null)
  useEffect(() => {
    let live = true
    Promise.all([loadLevels(), analyzer.catalog()]).then(([levels, catalog]) => live && setData({ levels, catalog }), () => {})
    return () => {
      live = false
    }
  }, [])
  const pick = useMemo(() => {
    if (!data || !Object.keys(data.levels).length) return null
    const level = nextLevel(history, data.levels)
    const sung = new Set(history.map((h) => h.songId).filter(Boolean))
    const byId = new Map(data.catalog.map((c) => [c.id, c]))
    const count = new Map<string, number>()
    for (const h of history) {
      const l = h.songId ? byId.get(h.songId)?.lang : null
      if (l) count.set(l, (count.get(l) ?? 0) + 1)
    }
    const langs = new Set([...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([l]) => l))
    const songs = data.catalog
      .filter((c) => !c.light && data.levels[c.id]?.[0] === level && !sung.has(c.id) && (!langs.size || (c.lang && langs.has(c.lang))))
      .sort((a, b) => (b.sung ?? 0) - (a.sung ?? 0) || (b.views ?? 0) - (a.views ?? 0))
      .slice(0, 5)
    return { level, songs }
  }, [data, history])
  if (!pick || !pick.songs.length) return null
  return (
    <Panel title="Sing next" note={`Level ${pick.level}, ${LEVEL_WORDS[pick.level - 1]}`} className={className}>
      <ul className="-mx-2">
        {pick.songs.map((c) => {
          const t = tidyTitle(c.title, c.artist ?? '')
          return (
            <li key={c.id}>
              <button type="button" onClick={() => openSong(c.id)} className="w-full flex items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-sub-alt transition-colors">
                <Cover id={c.id} className="w-10 shrink-0 rounded-lg" />
                <span className="min-w-0">
                  <span className="block truncate text-[14px] text-text">{t.title}</span>
                  {t.artist && <span className="block truncate text-[12px] text-sub">{t.artist}</span>}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

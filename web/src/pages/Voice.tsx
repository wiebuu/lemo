// /voice: your voice type and the songs that fit your voice best. The test is the same one the
// singing course uses; take it again any time.

import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, MicVocal, RotateCcw } from 'lucide-react'
import { analyzer, type CatalogItem } from '../api/analyzer'
import { signInWithGoogle, useAuth } from '../auth/firebase'
import { VoiceTest } from '../components/VoiceTest'
import { cx } from '../components/ui'
import { languageName, languagesIn } from '../lib/library'
import { midiToNoteName } from '../lib/music'
import { shelfLanguages, visitorHome } from '../lib/region'
import { bestSongs, rangeText, voiceType, type VoiceRange } from '../lib/voice'
import { putVoice, saveVoice, useVoice } from '../state/voice'
import { studio } from '../state/studio'
import { navigate } from './router'

const [KEY_LOW, KEY_HIGH] = [36, 84] // C2 … C6

/** Your voice type and range, on a strip of notes from C2 to C6. */
export function VoiceSummary({ v, compact }: { v: VoiceRange; compact?: boolean }) {
  const t = voiceType(v)
  const at = (m: number) => `${((Math.min(KEY_HIGH, Math.max(KEY_LOW, m)) - KEY_LOW) / (KEY_HIGH - KEY_LOW)) * 100}%`
  return (
    <div>
      <div className="text-[11px] uppercase tracking-[0.14em] text-sub">Your voice</div>
      <div className={cx('mt-0.5 font-semibold tracking-tight text-text', compact ? 'text-[22px]' : 'text-[28px] sm:text-[34px] leading-tight')}>{t.name}</div>
      <div className="mt-0.5 text-[13px] text-sub">{t.about} You sing <span className="text-text font-mono">{rangeText(v.low, v.high)}</span>.</div>
      <div className="relative mt-4 h-8">
        <div className="absolute inset-x-0 top-2.5 h-[3px] rounded-full bg-line" />
        <div className="absolute top-1.5 h-[11px] rounded-full bg-main/80" style={{ left: at(v.low), width: `calc(${at(v.high)} - ${at(v.low)})` }} />
        <div className="absolute top-[3px] w-4 h-4 -ml-2 rounded-full border-2 border-bg bg-main shadow" style={{ left: at(v.mid) }} title={`sits around ${midiToNoteName(Math.round(v.mid))}`} />
        {[36, 48, 60, 72, 84].map((m) => (
          <span key={m} className="absolute top-5 -translate-x-1/2 text-[10px] font-mono text-sub" style={{ left: at(m) }}>{midiToNoteName(m)}</span>
        ))}
      </div>
    </div>
  )
}

function useCatalog() {
  const [songs, setSongs] = useState<CatalogItem[] | null>(null)
  useEffect(() => {
    let live = true
    analyzer.catalog().then((all) => live && setSongs(all), () => live && setSongs([]))
    return () => {
      live = false
    }
  }, [])
  return songs
}

function SongsForYou({ v }: { v: VoiceRange }) {
  const songs = useCatalog()
  const [lang, setLang] = useState<string | null>(null)
  const [shown, setShown] = useState(15)
  const [opening, setOpening] = useState<string | null>(null)
  // your country's languages first: in the list (a close fit in them goes above a slightly closer one elsewhere) and in the filters
  const own = useMemo(() => shelfLanguages(visitorHome(), () => true), [])
  const fits = useMemo(() => {
    const all = songs ? bestSongs(v, songs) : []
    const rank = (s: (typeof all)[number]) => s.fit.score + Math.log10((s.views ?? 0) + 1) * 2 + (s.lang && own.includes(s.lang) ? 8 : 0)
    return all.sort((a, b) => rank(b) - rank(a))
  }, [songs, v, own])
  const langs = useMemo(() => {
    const found = languagesIn(fits).filter((l) => l.count >= 3)
    const at = (c: string) => (own.includes(c) ? own.indexOf(c) : 99)
    return found.sort((a, b) => at(a.code) - at(b.code) || b.count - a.count).slice(0, 6)
  }, [fits, own])
  const list = lang ? fits.filter((s) => s.lang === lang) : fits

  const open = async (id: string) => {
    setOpening(id)
    try {
      await studio.loadAnalyzed(id)
      navigate('/')
    } finally {
      setOpening(null)
    }
  }

  return (
    <section className="mt-8 sm:mt-10">
      <div className="text-[15px] font-semibold text-text">Songs for your voice</div>
      <div className="text-[12px] text-sub">The songs whose notes sit best in your range, best first.</div>
      {langs.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {[{ code: null as string | null, name: 'All' }, ...langs.map((l) => ({ code: l.code as string | null, name: languageName(l.code) }))].map((l) => (
            <button key={l.code ?? 'all'} type="button" onClick={() => { setLang(l.code); setShown(15) }}
              className={cx('h-7 px-3 rounded-full text-[12px] transition-colors', lang === l.code ? 'bg-main text-bg' : 'bg-sub-alt/70 text-sub hover:text-text')}>
              {l.name}
            </button>
          ))}
        </div>
      )}
      {!songs ? (
        <div className="mt-4 text-[13px] text-sub">Finding your songs…</div>
      ) : !list.length ? (
        <div className="mt-4 text-[13px] text-sub">No close matches yet. Try the test again somewhere quiet.</div>
      ) : (
        <ul className="mt-3 -mx-2" style={{ listStyle: 'none', padding: 0 }}>
          {list.slice(0, shown).map((s, i) => (
            <li key={s.id}>
              <button type="button" onClick={() => void open(s.id)} disabled={!!opening}
                className="w-full flex items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-sub-alt/50 transition-colors disabled:opacity-60">
                <span className="w-5 text-right text-[12px] text-sub tabular-nums shrink-0">{i + 1}</span>
                <span className="flex-1 min-w-0">
                  <span className="block truncate text-[14px] text-text">{s.title}</span>
                  <span className="block truncate text-[12px] text-sub">
                    {s.artist}{s.fit.shift ? `${s.artist ? ' · ' : ''}sing it an octave ${s.fit.shift < 0 ? 'lower' : 'higher'}` : ''}
                  </span>
                </span>
                <span className="text-[12px] font-medium tabular-nums text-main shrink-0">{opening === s.id ? 'opening…' : `${s.fit.score}% fit`}</span>
                <ChevronRight size={14} className="text-sub shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + 15)} className="mt-2 text-[13px] text-sub hover:text-text">Show more</button>
      )}
    </section>
  )
}

export function VoicePage() {
  const v = useVoice()
  const auth = useAuth()
  const [testing, setTesting] = useState(false)
  // signed in after taking the test as a guest: it goes on your profile too
  const signed = auth.status === 'signed-in'
  useEffect(() => {
    if (signed && v) putVoice(v)
  }, [signed, v])
  if (!v || testing) {
    return (
      <div className="not-prose pt-4 sm:pt-10 pb-6">
        <VoiceTest onDone={(r) => { saveVoice(r); setTesting(false) }} />
        {testing && (
          <div className="mt-6 text-center">
            <button type="button" onClick={() => setTesting(false)} className="text-[13px] text-sub hover:text-text">Keep my last result</button>
          </div>
        )}
      </div>
    )
  }
  return (
    <div className="not-prose">
      <VoiceSummary v={v} />
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setTesting(true)}
          className="h-9 px-4 rounded-full border border-line text-[13px] text-sub hover:text-text inline-flex items-center gap-1.5">
          <RotateCcw size={13} /> Take the test again
        </button>
        {!signed && (
          <button type="button" onClick={() => void signInWithGoogle()} className="h-9 px-1 text-[13px] text-main hover:opacity-80">
            Sign in to keep it on your profile
          </button>
        )}
      </div>
      <SongsForYou v={v} />
    </div>
  )
}

/** Under a singer's name on a profile: their voice type and range (yours opens /voice; none yet: a way to find it). */
export function ProfileVoice({ voice, mine }: { voice?: { low: number; high: number; mid: number } | null; mine?: boolean }) {
  const local = useVoice()
  const v = (mine && local) || voice || null
  // taken as a guest, or on this device only: it goes on your profile too
  useEffect(() => {
    if (mine && local && !voice) putVoice(local)
  }, [mine, local, voice])
  if (!v && !mine) return null
  const text = v ? <>{voiceType(v).name} <span className="text-sub font-mono">· {rangeText(v.low, v.high)}</span></> : 'Find your voice type'
  return mine ? (
    <button type="button" onClick={() => navigate('/voice')} className="mt-1 inline-flex items-center gap-1 text-[12px] sm:text-[13px] text-text hover:text-main transition-colors">
      <MicVocal size={13} className="text-main" /> {text} <ChevronRight size={12} className="text-sub" />
    </button>
  ) : (
    <div className="mt-1 inline-flex items-center gap-1 text-[12px] sm:text-[13px] text-text"><MicVocal size={13} className="text-main" /> {text}</div>
  )
}

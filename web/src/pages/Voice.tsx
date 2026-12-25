// /voice: your voice type and the songs that fit your voice best. The test is the same one the
// singing course uses; take it again any time.

import { useEffect, useMemo, useState } from 'react'
import { MicVocal, RotateCcw } from 'lucide-react'
import { VoiceMap } from '../components/VoiceMap'
import { PageHead, Panel, PILL } from './parts'
import { analyzer, type CatalogItem } from '../api/analyzer'
import { signInWithGoogle, useAuth } from '../auth/firebase'
import { VoiceTest } from '../components/VoiceTest'
import { Cover } from '../components/Cover'
import { cx } from '../components/ui'
import { languageName, languagesIn } from '../lib/library'
import { midiToNoteName } from '../lib/music'
import { shelfLanguages, visitorHome } from '../lib/region'
import { songsForYou, rangeText, voiceType, type VoiceRange } from '../lib/voice'
import { putVoice, saveVoice, useVoice } from '../state/voice'
import { studio } from '../state/studio'
import { navigate } from './router'

/** Where a song's notes lie in your range: the track is yours, the bar on it the song's. */
function RangeBar({ v, range }: { v: VoiceRange; range: [number, number] }) {
  const [a, b] = [Math.min(v.low, range[0]) - 1, Math.max(v.high, range[1]) + 1]
  const at = (m: number) => `${((m - a) / (b - a)) * 100}%`
  return (
    <span className="relative block w-16 sm:w-20 h-1.5 shrink-0" title={`${rangeText(range[0], range[1])}, in your ${rangeText(v.low, v.high)}`}>
      <span className="absolute inset-y-0 rounded-full bg-line" style={{ left: at(v.low), right: `calc(100% - ${at(v.high)})` }} />
      <span className="absolute inset-y-0 rounded-full bg-main/80" style={{ left: at(range[0]), right: `calc(100% - ${at(range[1])})` }} />
    </span>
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

const FIRST = 16 // songs shown at first

function SongsForYou({ v }: { v: VoiceRange }) {
  const songs = useCatalog()
  const [lang, setLang] = useState<string | null>(null)
  const [shown, setShown] = useState(FIRST)
  const [opening, setOpening] = useState<string | null>(null)
  // your country's languages first: in the list (a close fit in them goes above a slightly closer one elsewhere) and in the filters
  const own = useMemo(() => shelfLanguages(visitorHome(), () => true), [])
  const fits = useMemo(() => (songs ? songsForYou(v, songs, own) : []), [songs, v, own])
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
    <Panel title="Songs for your voice" note={<span className="hidden sm:inline">The bar shows the song in your range</span>}>
      {langs.length > 1 && (
        <div className="-mx-4 sm:mx-0 px-4 sm:px-0 mb-2 flex sm:flex-wrap gap-1.5 overflow-x-auto">
          {[{ code: null as string | null, name: 'All' }, ...langs.map((l) => ({ code: l.code as string | null, name: languageName(l.code) }))].map((l) => (
            <button key={l.code ?? 'all'} type="button" onClick={() => { setLang(l.code); setShown(FIRST) }}
              className={cx('h-8 px-3 rounded-full text-[13px] shrink-0 transition-colors', lang === l.code ? 'bg-text text-bg font-medium' : 'bg-sub-alt text-sub hover:text-text')}>
              {l.name}
            </button>
          ))}
        </div>
      )}
      {!songs ? (
        <div aria-label="loading" className="grid lg:grid-cols-2 gap-x-8">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 py-1.5"><span className="w-11 h-11 rounded-lg skeleton" /><span><span className="block h-3.5 w-36 rounded skeleton" /><span className="mt-1.5 block h-3 w-24 rounded skeleton" /></span></div>
          ))}
        </div>
      ) : !list.length ? (
        <p className="text-[14px] text-sub">No close matches yet. Try the test again somewhere quiet.</p>
      ) : (
        <ul className="-mx-2 grid grid-cols-1 lg:grid-cols-2 lg:gap-x-6">
          {list.slice(0, shown).map((s) => (
            <li key={s.id} className="min-w-0">
              <button type="button" onClick={() => void open(s.id)} disabled={!!opening}
                className="w-full flex items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-sub-alt transition-colors disabled:opacity-60">
                <Cover id={s.id} className="w-11 shrink-0 rounded-lg" />
                <span className="flex-1 min-w-0">
                  <span className="block truncate text-[14px] text-text">{s.title}</span>
                  <span className="block truncate text-[12px] text-sub">
                    {opening === s.id ? 'Opening…' : s.fit.shift ? `Sing it an octave ${s.fit.shift < 0 ? 'lower' : 'higher'}` : s.artist}
                  </span>
                </span>
                {s.range && <RangeBar v={v} range={[s.range[0] + s.fit.shift, s.range[1] + s.fit.shift]} />}
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + FIRST)} className={cx(PILL, 'mt-3 w-full sm:w-auto')}>Show more</button>
      )}
    </Panel>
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
      <div className="pt-1 sm:pt-6">
        <VoiceTest wide onDone={(r) => { saveVoice(r); setTesting(false) }} />
        {testing && (
          <div className="mt-6 text-center">
            <button type="button" onClick={() => setTesting(false)} className="h-9 px-3 text-[13px] text-sub hover:text-text">Keep my last result</button>
          </div>
        )}
      </div>
    )
  }
  const t = voiceType(v)
  const facts: [string, string][] = [['Lowest note', midiToNoteName(v.low)], ['Highest note', midiToNoteName(v.high)], ['Most comfortable', midiToNoteName(Math.round(v.mid))]]
  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <PageHead title={<>You’re a <span className="accent-text">{t.name.toLowerCase()}</span></>} text={t.about}>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setTesting(true)} className={PILL}><RotateCcw size={13} /> Test again</button>
          {!signed && <button type="button" onClick={() => void signInWithGoogle()} className={PILL}>Sign in to save it</button>}
        </div>
      </PageHead>
      <div className="-mt-1 sm:-mt-3 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_240px] gap-3 sm:gap-4">
        <Panel><VoiceMap v={v} /></Panel>
        <div className="grid grid-cols-3 lg:grid-cols-1 gap-3 sm:gap-4">
          {facts.map(([label, value]) => (
            <div key={label} className="min-w-0 rounded-2xl bg-sub-alt/50 px-3.5 sm:px-5 py-3 flex flex-col justify-center">
              <div className="text-[12px] sm:text-[12.5px] text-sub leading-tight">{label}</div>
              <div className="mt-1 text-[22px] sm:text-[26px] font-semibold tracking-tight leading-tight text-text">{value}</div>
            </div>
          ))}
        </div>
      </div>
      <SongsForYou v={v} />
    </div>
  )
}

/** On a profile's line under the name: the voice type and range (yours opens /voice; none yet: a way to find it). */
export function ProfileVoice({ voice, mine }: { voice?: { low: number; high: number; mid: number } | null; mine?: boolean }) {
  const local = useVoice()
  const v = (mine && local) || voice || null
  // taken as a guest, or on this device only: it goes on your profile too
  useEffect(() => {
    if (mine && local && !voice) putVoice(local)
  }, [mine, local, voice])
  if (!v && !mine) return null
  const text = v ? <><span className="text-text">{voiceType(v).name}</span> <span className="font-mono text-[0.92em]">{rangeText(v.low, v.high).replace(' – ', '–')}</span></> : <span className="text-main">Find your voice type</span>
  return mine ? (
    <button type="button" onClick={() => navigate('/voice')} title="Your voice"
      className="inline-flex items-center gap-1 hover:text-text transition-colors">
      <MicVocal size={12} className="text-main shrink-0" /> {text}
    </button>
  ) : (
    <span className="inline-flex items-center gap-1"><MicVocal size={12} className="text-main shrink-0" /> {text}</span>
  )
}

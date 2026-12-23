import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Activity, Compass, ArrowLeft, ArrowRight, ChevronRight, Crown, Gauge, GraduationCap, Headphones, Loader2, Play, User, X } from 'lucide-react'
import { analyzer, type CatalogItem } from '../api/analyzer'
import { signedIn, signInWithGoogle } from '../auth/firebase'
import { shelfLanguages, visitorHome } from '../lib/region'
import { shuffled, visitSeed } from '../lib/library'
import { studio } from '../state/studio'
import { cx } from './ui'
import { startTour } from '../state/tour'
import { SONG_STEP } from './Tour'

/*
 * The welcome guide: what Lemody is, in a few short cards with a picture each. The singer
 * picks what they want to see first (or everything), and every way out ends at a song to
 * sing — and, for a guest, an invitation to sign in. A second version greets someone who
 * has just made an account.
 */

// ---- pictures (one per card, drawn in the theme's colours) ----------------------------------

const W = 320
const H = 160

function Pic({ children, label }: { children: ReactNode; label: string }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="w-full aspect-[2/1] rounded-2xl bg-sub-alt/50">
      {children}
    </svg>
  )
}

/** faint pitch grid with note names */
const Grid = ({ names = true }: { names?: boolean }) => (
  <g>
    {[30, 60, 90, 120].map((y, i) => (
      <g key={y}>
        <line x1={names ? 34 : 14} x2={W - 14} y1={y} y2={y} stroke="var(--text)" strokeOpacity=".06" />
        {names && <text x={14} y={y + 3} fontSize="8" fill="var(--sub)" fontFamily="inherit">{['G4', 'E4', 'C4', 'A3'][i]}</text>}
      </g>
    ))}
  </g>
)

const MELODY = 'M34 104 C60 104 64 76 92 76 S122 76 136 62 S168 46 190 48 S220 70 244 70 S280 58 306 58'
const VOICE = 'M34 108 C58 106 66 80 92 79 S120 78 136 66 S166 50 186 52'

/** the singer's line and yours, the playhead, a moving dot */
function GraphPic({ legend = true }: { legend?: boolean }) {
  return (
    <Pic label="the original singer's melody as a grey line, your voice as a coloured line following it">
      <Grid />
      <path d={MELODY} pathLength={1} className="wl-draw" fill="none" stroke="var(--sub)" strokeWidth="3" strokeLinecap="round" />
      <path d={VOICE} pathLength={1} className="wl-draw wl-late" fill="none" stroke="var(--main)" strokeWidth="3.5" strokeLinecap="round" />
      <line x1="186" x2="186" y1="14" y2="146" stroke="var(--main)" strokeOpacity=".45" strokeWidth="1.5" />
      <circle cx="186" cy="52" r="5" fill="var(--main)" className="wl-pulse" />
      {legend && (
        <g fontSize="9" fontFamily="inherit">
          <line x1="214" x2="228" y1="128" y2="128" stroke="var(--main)" strokeWidth="3" strokeLinecap="round" />
          <text x="233" y="131" fill="var(--text)">you</text>
          <line x1="256" x2="270" y1="128" y2="128" stroke="var(--sub)" strokeWidth="3" strokeLinecap="round" />
          <text x="275" y="131" fill="var(--text)">singer</text>
        </g>
      )}
    </Pic>
  )
}

function SongsPic() {
  const rows = [
    { y: 26, t: 0.62, a: 0.4 },
    { y: 66, t: 0.78, a: 0.55, on: true },
    { y: 106, t: 0.5, a: 0.35 },
  ]
  return (
    <Pic label="a list of songs, one picked to sing">
      {rows.map((r, i) => (
        <g key={i} className="wl-pop" style={{ animationDelay: `${i * 90}ms` }}>
          <rect x="40" y={r.y} width="240" height="30" rx="9" fill={r.on ? 'var(--main)' : 'var(--sub-alt)'} fillOpacity={r.on ? 0.16 : 1}
            stroke={r.on ? 'var(--main)' : 'none'} strokeOpacity=".6" />
          <rect x="52" y={r.y + 8} width={120 * r.t} height="6" rx="3" fill="var(--text)" fillOpacity={r.on ? 0.9 : 0.45} />
          <rect x="52" y={r.y + 18} width={120 * r.a} height="4" rx="2" fill="var(--sub)" fillOpacity=".6" />
          <circle cx="258" cy={r.y + 15} r="9" fill={r.on ? 'var(--main)' : 'var(--bg)'} />
          <path d={`M255 ${r.y + 10} L263 ${r.y + 15} L255 ${r.y + 20}Z`} fill={r.on ? 'var(--bg)' : 'var(--sub)'} />
        </g>
      ))}
    </Pic>
  )
}

/** a phone and a computer: the video above the graph, and behind it */
function VideoPic() {
  return (
    <Pic label="on a phone the song's video sits above the graph; on a computer it is behind it">
      <g className="wl-pop">
        <rect x="46" y="14" width="66" height="132" rx="11" fill="var(--bg)" stroke="var(--text)" strokeOpacity=".22" strokeWidth="1.5" />
        <rect x="52" y="24" width="54" height="32" rx="5" fill="var(--main)" fillOpacity=".28" />
        <path d="M75 34 L85 40 L75 46Z" fill="var(--main)" />
        <path d="M56 94 C62 94 63 82 70 82 S79 90 86 88 S95 76 102 78" pathLength={1} className="wl-draw" fill="none" stroke="var(--text)" strokeOpacity=".75" strokeWidth="2.5" strokeLinecap="round" />
        <rect x="60" y="116" width="38" height="4" rx="2" fill="var(--main)" />
        <circle cx="79" cy="133" r="5" fill="var(--text)" fillOpacity=".25" />
      </g>
      <g className="wl-pop" style={{ animationDelay: '120ms' }}>
        <rect x="136" y="30" width="146" height="92" rx="9" fill="var(--main)" fillOpacity=".2" stroke="var(--text)" strokeOpacity=".22" strokeWidth="1.5" />
        <path d="M203 43 L217 51 L203 59Z" fill="var(--main)" fillOpacity=".55" />
        <path d="M152 88 C166 88 169 76 186 76 S209 84 226 82 S249 70 266 72" pathLength={1} className="wl-draw wl-late" fill="none" stroke="var(--text)" strokeWidth="3" strokeLinecap="round" />
        <rect x="182" y="106" width="54" height="4" rx="2" fill="var(--main)" />
        <path d="M120 130 H298" stroke="var(--text)" strokeOpacity=".22" strokeWidth="3" strokeLinecap="round" />
      </g>
    </Pic>
  )
}

function MicPic() {
  return (
    <Pic label="a microphone hearing you sing, the lyrics lighting up word by word">
      <g transform="translate(70 34)">
        <rect x="0" y="0" width="28" height="50" rx="14" fill="none" stroke="var(--text)" strokeWidth="3" />
        <path d="M-10 30 a24 24 0 0 0 48 0 M14 54 v16 M2 72 h24" fill="none" stroke="var(--text)" strokeWidth="3" strokeLinecap="round" />
        {[0, 1, 2].map((i) => (
          <path key={i} d={`M${44 + i * 12} 12 a${18 + i * 10} ${18 + i * 10} 0 0 1 0 ${28 + i * 0}`} className="wl-wave" style={{ animationDelay: `${i * 220}ms` }}
            fill="none" stroke="var(--main)" strokeWidth="3" strokeLinecap="round" />
        ))}
      </g>
      <g fontSize="15" fontFamily="inherit" fontWeight="600">
        <text x="160" y="72" fill="var(--main)">sing</text>
        <text x="198" y="72" fill="var(--text)">along</text>
        <text x="245" y="72" fill="var(--sub)">to</text>
        <text x="160" y="98" fill="var(--sub)" fontSize="11" fontWeight="400">the lyrics follow the song</text>
      </g>
    </Pic>
  )
}

function ScorePic() {
  const parts: [string, number][] = [['pitch', 0.86], ['in key', 0.92], ['rhythm', 0.71], ['steady', 0.8]]
  const c = 2 * Math.PI * 40
  return (
    <Pic label="your score: 82%, and separate scores for pitch, key, rhythm and steadiness">
      <g transform="translate(78 80)">
        <circle r="40" fill="none" stroke="var(--text)" strokeOpacity=".08" strokeWidth="9" />
        <circle r="40" fill="none" stroke="var(--main)" strokeWidth="9" strokeLinecap="round" transform="rotate(-90)"
          strokeDasharray={`${c * 0.82} ${c}`} className="wl-ring" style={{ ['--c' as string]: c }} />
        <text textAnchor="middle" y="6" fontSize="20" fontWeight="600" fill="var(--text)" fontFamily="inherit">82%</text>
      </g>
      {parts.map(([name, v], i) => (
        <g key={name} transform={`translate(150 ${38 + i * 26})`} fontFamily="inherit">
          <text y="4" fontSize="10" fill="var(--sub)">{name}</text>
          <rect x="48" y="-4" width="110" height="8" rx="4" fill="var(--text)" fillOpacity=".08" />
          <rect x="48" y="-4" width={110 * v} height="8" rx="4" fill="var(--main)" className="wl-grow" style={{ animationDelay: `${i * 100}ms` }} />
        </g>
      ))}
    </Pic>
  )
}

function HighLowPic() {
  return (
    <Pic label="above the line means sing lower, below it means sing higher">
      <Grid names={false} />
      <path d="M24 80 H296" stroke="var(--sub)" strokeWidth="3" strokeLinecap="round" />
      <path d="M40 54 C70 52 100 56 130 54" pathLength={1} className="wl-draw" fill="none" stroke="var(--sharp)" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M180 106 C210 108 240 104 276 106" pathLength={1} className="wl-draw wl-late" fill="none" stroke="var(--flat)" strokeWidth="3.5" strokeLinecap="round" />
      <g fontFamily="inherit" fontSize="10">
        <path d="M85 30 v12 m-5 -5 l5 5 5 -5" stroke="var(--sharp)" strokeWidth="2" fill="none" strokeLinecap="round" />
        <text x="96" y="38" fill="var(--sharp)">too high · go lower</text>
        <path d="M228 132 v-12 m-5 5 l5 -5 5 5" stroke="var(--flat)" strokeWidth="2" fill="none" strokeLinecap="round" />
        <text x="140" y="140" fill="var(--flat)">too low · go higher</text>
      </g>
    </Pic>
  )
}

function DifficultyPic() {
  const bands: [string, number, number][] = [['easy', 34, 0.35], ['normal', 20, 0.55], ['strict', 9, 0.8]]
  return (
    <Pic label="three difficulties: easy allows a wide band around each note, strict a narrow one">
      {bands.map(([name, half, op], i) => (
        <g key={name} transform={`translate(${30 + i * 96} 0)`} fontFamily="inherit">
          <rect x="0" y={80 - half} width="72" height={half * 2} rx="6" fill="var(--main)" fillOpacity={0.1 + op * 0.12} />
          <line x1="0" x2="72" y1="80" y2="80" stroke="var(--sub)" strokeWidth="3" strokeLinecap="round" />
          <text x="36" y="140" textAnchor="middle" fontSize="11" fill="var(--text)">{name}</text>
        </g>
      ))}
    </Pic>
  )
}

function PodiumPic() {
  const bars: [number, number, string][] = [[1, 70, '2'], [0, 96, '1'], [2, 52, '3']]
  return (
    <Pic label="a podium: the day's best singers">
      {bars.map(([pos, h, n]) => (
        <g key={n} transform={`translate(${84 + pos * 56} 0)`} className="wl-pop" style={{ animationDelay: `${pos * 120}ms` }}>
          <rect x="0" y={136 - h} width="48" height={h} rx="8" fill={n === '1' ? 'var(--main)' : 'var(--text)'} fillOpacity={n === '1' ? 0.85 : 0.14} />
          <text x="24" y={136 - h + 20} textAnchor="middle" fontSize="14" fontWeight="600" fill={n === '1' ? 'var(--bg)' : 'var(--text)'} fontFamily="inherit">{n}</text>
        </g>
      ))}
      <path d="M180 22 l7 9 7 -12 7 12 7 -9 -3 16 h-22z" transform="translate(-34 0)" fill="var(--main)" className="wl-pop" style={{ animationDelay: '300ms' }} />
    </Pic>
  )
}

function CoursePic() {
  return (
    <Pic label="lessons as steps going up, each with stars">
      {[0, 1, 2, 3, 4].map((i) => {
        const x = 40 + i * 52, y = 118 - i * 20, done = i < 3
        return (
          <g key={i} className="wl-pop" style={{ animationDelay: `${i * 90}ms` }}>
            <rect x={x} y={y} width="44" height={136 - y} rx="7" fill="var(--main)" fillOpacity={done ? 0.22 : 0.07} />
            <circle cx={x + 22} cy={y - 12} r="7" fill={done ? 'var(--main)' : 'none'} stroke="var(--main)" strokeWidth="2" />
            {done && <path d={`M${x + 18} ${y - 12} l3 3 5 -6`} stroke="var(--bg)" strokeWidth="2" fill="none" strokeLinecap="round" />}
          </g>
        )
      })}
    </Pic>
  )
}

function TipsPic() {
  return (
    <Pic label="headphones on: the mic hears only you, not the song">
      <g transform="translate(70 30)" fill="none" stroke="var(--text)" strokeWidth="4" strokeLinecap="round">
        <path d="M0 70 v-22 a40 40 0 0 1 80 0 v22" />
        <rect x="-6" y="56" width="18" height="34" rx="7" fill="var(--main)" stroke="none" />
        <rect x="68" y="56" width="18" height="34" rx="7" fill="var(--main)" stroke="none" />
      </g>
      <g fontFamily="inherit">
        <text x="186" y="66" fontSize="12" fill="var(--text)" fontWeight="600">the mic hears you</text>
        <text x="186" y="84" fontSize="12" fill="var(--sub)">not the song</text>
        <path d="M188 104 l6 6 12 -13" stroke="var(--main)" strokeWidth="3" fill="none" strokeLinecap="round" className="wl-pop" style={{ animationDelay: '250ms' }} />
      </g>
    </Pic>
  )
}

function ProfilePic() {
  return (
    <Pic label="your profile: your days of singing and your progress">
      <circle cx="62" cy="58" r="20" fill="var(--main)" fillOpacity=".25" />
      <rect x="94" y="46" width="90" height="9" rx="4.5" fill="var(--text)" fillOpacity=".7" />
      <rect x="94" y="62" width="60" height="6" rx="3" fill="var(--sub)" fillOpacity=".6" />
      {Array.from({ length: 28 }, (_, i) => (
        <rect key={i} x={42 + (i % 14) * 17} y={96 + Math.floor(i / 14) * 17} width="13" height="13" rx="3"
          fill="var(--main)" fillOpacity={[0.08, 0.3, 0.55, 0.9][(i * 7 + (i >> 2)) % 4]} className="wl-pop" style={{ animationDelay: `${i * 18}ms` }} />
      ))}
    </Pic>
  )
}

// ---- what's in the guide ---------------------------------------------------------------------

interface Card { title: string; body: string; pic: ReactNode }
interface Topic { id: string; title: string; blurb: string; icon: typeof Play; cards: Card[] }

const TOPICS: Topic[] = [
  {
    id: 'how', title: 'How it works', blurb: 'Pick a song, sing, get a score', icon: Play,
    cards: [
      { title: 'Pick a song you love', pic: <SongsPic />, body: 'Over 6,000 songs in many languages. Tap ▷ on a song to watch 10 seconds of it, or tap its name to open it with its lyrics.' },
      { title: 'The song plays from its video', pic: <VideoPic />, body: 'The music comes from the song’s own YouTube video. On a phone it sits above the graph, on a computer it fills the screen behind it. The lyrics run underneath.' },
      { title: 'Sing along', pic: <MicPic />, body: 'Press Sing, let Lemody use your mic, and sing with the music. Lemody listens in your browser, with nothing to install. A take is only uploaded if it makes today’s top and you agreed to that.' },
      { title: 'See how you did', pic: <ScorePic />, body: 'Every take gets a score, split into melody, key, rhythm, tone and more, so you know what to work on next. Press play on the results to hear yourself with the music.' },
    ],
  },
  {
    id: 'graph', title: 'Reading the graph', blurb: 'Your voice on the melody, live', icon: Activity,
    cards: [
      { title: 'Two lines: the singer and you', pic: <GraphPic />, body: 'The grey line is how the original singer sings it; your voice draws the coloured line as you sing. Higher on the graph is a higher note. Match the shape and you’re singing it right.' },
      { title: 'Higher or lower?', pic: <HighLowPic />, body: 'Above the grey line, you’re sharp: sing a little lower. Below it, you’re flat: go higher. Any key or octave that suits your voice counts.' },
    ],
  },
  {
    id: 'scores', title: 'Your scores', blurb: 'What each number means', icon: Gauge,
    cards: [
      { title: 'More than one number', pic: <ScorePic />, body: 'Melody: did you follow the tune. In key: did you fit the music. Rhythm: did you come in on time. Steady: did long notes hold. Tap any score on the results to see where on the song it went up or down.' },
      { title: 'Pick your difficulty', pic: <DifficultyPic />, body: 'Easy forgives a lot, normal is a fair test, strict wants every note close. Change it any time in the bar above the song: the button says which one is on.' },
    ],
  },
  {
    id: 'top', title: 'Leaderboard', blurb: 'Today’s best singers', icon: Crown,
    cards: [
      { title: 'Make today’s top 100', pic: <PodiumPic />, body: 'Sing at least 10 seconds of a song: whatever you score, your take can land on today’s top. Easy, normal and strict each have their own top 100, and there are boards for the most practice today and of all time too.' },
    ],
  },
  {
    id: 'course', title: 'Singing course', blurb: 'Learn to sing in tune, free', icon: GraduationCap,
    cards: [
      { title: 'Learn one note at a time', pic: <CoursePic />, body: 'Short lessons teach you to find a note and hold it in tune, then to move between notes. Lemody plays each note, listens, and shows if you’re high or low until you land it.' },
    ],
  },
  {
    id: 'tips', title: 'Tips for a great take', blurb: 'Headphones and a quiet room', icon: Headphones,
    cards: [
      { title: 'Headphones make it work', pic: <TipsPic />, body: 'With the song on your speaker, the mic hears it too and your line gets messy. Wired earphones are best; a quiet room and the phone close to your mouth help as well.' },
    ],
  },
]
const PROFILE: Topic = {
  id: 'profile', title: 'Your profile', blurb: 'Every test, your streak, your days', icon: User,
  cards: [
    { title: 'Everything you sing, kept', pic: <ProfilePic />, body: 'Your profile shows each test you finish, your streak, the days you sang and how your scores are going. Add a bio and links, and others can find you on the leaderboard.' },
  ],
}

/** The best-known song in the visitor's own language (for "sing a song now"). */
function useFirstSong(): CatalogItem | null {
  const [song, setSong] = useState<CatalogItem | null>(null)
  useEffect(() => {
    let live = true
    analyzer.catalog().then((all) => {
      if (!live) return
      const count = new Map<string, number>()
      for (const c of all) if (c.lang) count.set(c.lang, (count.get(c.lang) ?? 0) + 1)
      const [lang] = shelfLanguages(visitorHome(), (l) => (count.get(l) ?? 0) >= 4)
      const pool = all.filter((c) => (lang ? c.lang === lang : true))
      // one of the five best known, a different one each visit
      const top = pool.sort((a, b) => (b.views ?? -1) - (a.views ?? -1)).slice(0, 5)
      setSong(shuffled(top, visitSeed())[0] ?? null)
    }, () => {})
    return () => {
      live = false
    }
  }, [])
  return song
}

/**
 * The guide. `fresh`: someone who just made an account (greets them, explains their profile,
 * no sign-in ask). `name`: their first name, for the greeting.
 */
export function Welcome({ onClose, fresh, name }: { onClose: () => void; fresh?: boolean; name?: string }) {
  /** the guided tour over the real app: from the start on the home screen, from the song steps with a song open */
  const tour = () => {
    onClose()
    setTimeout(() => startTour(studio.snap.track ? SONG_STEP : 0), 250)
  }
  const topics = useMemo(() => (fresh ? [PROFILE, ...TOPICS] : TOPICS), [fresh])
  // where we are: the topic list, or a card (in one topic, or the whole tour)
  const [at, setAt] = useState<{ topics: Topic[]; i: number } | null>(null)
  const [end, setEnd] = useState(false)
  const song = useFirstSong()
  const [opening, setOpening] = useState(false)
  const cards = at ? at.topics.flatMap((t) => t.cards.map((c) => ({ ...c, topic: t }))) : []
  const card = at ? cards[at.i] : null

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), onClose())
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const sing = async () => {
    if (!song) return onClose()
    setOpening(true)
    try {
      await studio.loadAnalyzed(song.id)
    } finally {
      onClose()
    }
  }
  const signIn = async () => {
    await signInWithGoogle()
    if (signedIn()) onClose()
  }
  const next = () => {
    if (!at) return
    if (at.i < cards.length - 1) return setAt({ ...at, i: at.i + 1 })
    // the end of one topic: back to the list; of the whole tour: the last card
    if (at.topics.length === 1) setAt(null)
    else {
      setAt(null)
      setEnd(true)
    }
  }

  const songName = song ? `“${song.title}”` : 'a song'
  const singButton = (
    <button type="button" onClick={() => void sing()} disabled={opening}
      className="w-full h-11 rounded-full bg-main text-bg text-sm font-medium inline-flex items-center justify-center gap-2 active:scale-[.99] disabled:opacity-70">
      {opening ? <Loader2 size={16} className="animate-spin" /> : <Play size={15} className="fill-current" />}
      <span className="truncate">Sing {songName}</span>
    </button>
  )

  let body: ReactNode
  if (end) {
    body = (
      <div className="flex flex-col">
        <GraphPic legend={false} />
        <h2 className="mt-4 text-lg sm:text-xl font-semibold text-text tracking-tight">You’re ready</h2>
        <p className="mt-1.5 text-[13px] sm:text-sm text-sub leading-relaxed">
          Start with one everybody knows. Put your earphones in, press the mic, and sing along.
        </p>
        <div className="mt-5 flex flex-col gap-2">
          {singButton}
          {!fresh && !signedIn() && (
            <button type="button" onClick={() => void signIn()} className="w-full h-11 rounded-full bg-sub-alt text-text text-sm hover:bg-sub-alt/80">
              Sign in with Google to save your results
            </button>
          )}
        </div>
        {!fresh && !signedIn() && <p className="mt-2.5 text-center text-[11px] text-sub">Free. Keeps every test, your streak, and puts your name on the leaderboard.</p>}
      </div>
    )
  } else if (card && at) {
    const T = card.topic
    body = (
      <div className="flex flex-col">
        <div key={at.i} className="wl-in">
          {card.pic}
          <div className="mt-4 flex items-center gap-1.5 text-[10.5px] uppercase tracking-wider text-main"><T.icon size={12} />{T.title}</div>
          <h2 className="mt-1 text-lg sm:text-xl font-semibold text-text tracking-tight">{card.title}</h2>
          <p className="mt-1.5 text-[13px] sm:text-sm text-sub leading-relaxed min-h-[4.5rem]">{card.body}</p>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <button type="button" onClick={() => (at.i ? setAt({ ...at, i: at.i - 1 }) : setAt(null))} aria-label="back"
            className="w-10 h-10 shrink-0 rounded-full bg-sub-alt text-text flex items-center justify-center hover:bg-sub-alt/80"><ArrowLeft size={16} /></button>
          <div className="flex-1 flex justify-center gap-1.5" aria-hidden>
            {cards.map((_, k) => <span key={k} className={cx('h-1.5 rounded-full transition-all', k === at.i ? 'w-5 bg-main' : 'w-1.5 bg-text/20')} />)}
          </div>
          <button type="button" onClick={next}
            className="h-10 shrink-0 rounded-full bg-main text-bg text-[13px] font-medium px-4 inline-flex items-center gap-1.5">
            {at.i < cards.length - 1 ? 'Next' : at.topics.length === 1 ? 'Done' : 'Finish'} <ArrowRight size={14} />
          </button>
        </div>
      </div>
    )
  } else {
    body = (
      <div className="flex flex-col">
        <GraphPic />
        <h2 className="mt-3 sm:mt-4 text-lg sm:text-2xl font-semibold text-text tracking-tight">
          {fresh ? `You’re in${name ? `, ${name}` : ''}` : 'Sing any song. See your voice.'}
        </h2>
        <p className="mt-1.5 text-[13px] sm:text-sm text-sub leading-relaxed">
          {fresh
            ? 'Your tests, streak and progress are saved from now on, on every device. Here’s what you can do.'
            : 'Lemody draws your pitch live on the original singer’s melody, scores every take, and teaches you to sing in tune. Free, in your browser.'}
        </p>
        <div className="mt-3 sm:mt-4 text-[10.5px] uppercase tracking-wider text-sub">or read about</div>
        <div className="mt-2 grid sm:grid-cols-2 gap-1 sm:gap-1.5">
          {topics.map((t) => (
            <button key={t.id} type="button" onClick={() => setAt({ topics: [t], i: 0 })}
              className="group flex items-center gap-2.5 sm:gap-3 rounded-xl bg-sub-alt/50 hover:bg-sub-alt px-2.5 sm:px-3 py-1.5 sm:py-2.5 text-left transition-colors">
              <span className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 rounded-full bg-main/15 text-main flex items-center justify-center"><t.icon size={14} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] text-text font-medium leading-tight">{t.title}</span>
                <span className="block text-[11px] text-sub truncate">{t.blurb}</span>
              </span>
              <ChevronRight size={15} className="text-sub group-hover:text-text shrink-0" />
            </button>
          ))}
        </div>
        <div className="sticky -bottom-4 sm:static -mx-4 px-4 sm:mx-0 sm:px-0 pt-3 pb-1 mt-1 sm:mt-4 bg-bg sm:bg-transparent flex flex-col sm:flex-row gap-2">
          <button type="button" onClick={tour}
            className="sm:flex-1 h-11 rounded-full bg-main text-bg text-sm font-medium inline-flex items-center justify-center gap-2 active:scale-[.99]">
            <Compass size={16} /> Show me around
          </button>
          <button type="button" onClick={() => void sing()} disabled={opening}
            className="sm:flex-1 h-11 rounded-full bg-sub-alt text-text text-sm hover:bg-sub-alt/80 inline-flex items-center justify-center gap-2 px-4 disabled:opacity-70">
            {opening ? <Loader2 size={15} className="animate-spin" /> : <Play size={14} className="fill-current" />}
            <span className="truncate">Just sing {songName}</span>
          </button>
        </div>
      </div>
    )
  }

  return createPortal(
    <div data-page-dialog className="overlay-in fixed inset-0 z-[90] bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal aria-label="welcome to Lemody"
        className="sheet-in modal-card relative w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[94dvh] overflow-y-auto overscroll-contain px-4 sm:px-6 pt-4 sm:pt-6 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-6">
        <div className="flex items-center justify-between mb-3">
          <span className="text-[11px] text-sub">{end ? 'All set' : at ? `${at.i + 1} of ${cards.length}` : fresh ? 'Welcome' : 'Welcome to Lemody'}</span>
          <button type="button" onClick={onClose} aria-label="close" className="-mr-1 p-1.5 rounded-full text-sub hover:text-text hover:bg-sub-alt"><X size={16} /></button>
        </div>
        {body}
      </div>
    </div>,
    document.body,
  )
}

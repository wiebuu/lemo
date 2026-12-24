import { levelName } from './levels'
import { useEffect, useRef } from 'react'
import { Crown, Globe, Lock, X } from 'lucide-react'
import { signInWithGoogle, useAuth } from '../auth/firebase'
import { studio, type Snapshot } from '../state/studio'
import { cx, Tip, useStudio } from './ui'

const COLORS = ['var(--main)', '#60a5fa', '#f472b6', '#facc15', '#34d399', '#f8fafc']

/** A burst of confetti from both sides of the screen (skipped when the system asks for less motion). */
function burst(layer: HTMLElement) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const w = innerWidth
  const h = innerHeight
  const count = w < 640 ? 34 : 60
  for (let i = 0; i < count; i++) {
    const left = i % 2 === 0
    const piece = document.createElement('span')
    const size = 6 + Math.random() * 6
    const round = Math.random() < 0.3
    Object.assign(piece.style, {
      position: 'absolute', top: `${h * (0.55 + Math.random() * 0.2)}px`, left: left ? '-12px' : `${w + 12}px`,
      width: `${size}px`, height: `${round ? size : size * 0.45}px`, borderRadius: round ? '50%' : '1px',
      background: COLORS[i % COLORS.length], willChange: 'transform, opacity',
    })
    layer.appendChild(piece)
    // shot up and inwards from the edge, then falling and fluttering
    const dir = left ? 1 : -1
    const dx = dir * (w * (0.15 + Math.random() * 0.4))
    const up = h * (0.3 + Math.random() * 0.35)
    const spin = (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 540)
    const time = 1500 + Math.random() * 900
    const a = piece.animate(
      [
        { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
        { transform: `translate(${dx * 0.7}px, ${-up}px) rotate(${spin * 0.4}deg)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${dx}px, ${-up + h * 0.45}px) rotate(${spin}deg)`, opacity: 0 },
      ],
      { duration: time, delay: Math.random() * 180, easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)', fill: 'forwards' },
    )
    a.onfinish = () => piece.remove()
  }
}

/** Your take is on today's top and hasn't been put away yet: its row shows over the score. */
export const topRowShown = ({ topRank: t }: Pick<Snapshot, 'topRank'>) => !!t?.id && !t.seen && (t.guest || t.voice !== 'no')

/** Your take made today's top: confetti (what to do with it is the row over the score). */
export function TopCelebration() {
  const s = useStudio()
  const layer = useRef<HTMLDivElement>(null)
  const id = s.topRank?.id ?? null
  useEffect(() => {
    if (id && layer.current) burst(layer.current)
  }, [id])
  return <div ref={layer} className="fixed inset-0 z-[60] pointer-events-none overflow-hidden" aria-hidden />
}

const ROW = 'fade-in w-full h-11 short:h-9 flex items-center gap-2.5 rounded-xl bg-sub-alt/70 pl-3 pr-1 text-[13px] whitespace-nowrap'

/**
 * Over the score, in its own row: your place today, and whether everyone may hear your voice
 * (private until you say so; your score and line show either way). ✕ tucks it away.
 */
export function TopRow() {
  const top = useStudio().topRank
  if (!top) return null
  return (
    <div role="status" className={ROW}>
      <Crown size={16} className="text-main shrink-0" />
      <span className="flex-1 min-w-0 truncate font-medium text-text">#{top.rank} today <span className="text-sub font-normal capitalize">{levelName(top.level)}</span></span>
      {top.guest ? (
        <button type="button" onClick={() => void studio.signInFromTop()} className="h-8 px-3 rounded-full text-main font-medium">Sign in to show your name</button>
      ) : (
        <VoiceSwitchPill shared={top.voice === 'shared'} />
      )}
      <button type="button" onClick={() => studio.skipTop()} aria-label="close" className="w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-sub hover:text-text"><X size={16} /></button>
    </div>
  )
}

/** A guest's results: one quiet line, instead of a window over the score. */
export function SaveScores() {
  const guest = useAuth().status === 'signed-out'
  if (!guest) return null
  return (
    <button type="button" onClick={() => void signInWithGoogle()} className={cx(ROW, 'pr-3 text-left')}>
      <span className="flex-1 min-w-0 truncate text-sub">Keep your scores</span>
      <span className="text-main font-medium">Sign in</span>
    </button>
  )
}

/** Private | public: who may hear your voice. Changes at once (saved in the background). */
function VoiceSwitchPill({ shared }: { shared: boolean }) {
  const opt = (pub: boolean, Icon: typeof Lock, label: string, tip: string) => (
    <Tip tip={tip}>
      <button type="button" aria-pressed={shared === pub} onClick={() => studio.setTopVoicePublic(pub)}
        className={cx('relative z-10 w-[4.75rem] h-7 flex items-center justify-center gap-1 rounded-full text-[12px] font-medium transition-colors', shared === pub ? 'text-text' : 'text-sub hover:text-text')}>
        <Icon size={11} /> {label}
      </button>
    </Tip>
  )
  return (
    <div className="relative flex items-center bg-sub-alt rounded-full p-0.5">
      <span aria-hidden className="absolute top-0.5 bottom-0.5 w-[calc(50%-2px)] rounded-full bg-bg transition-transform duration-300 ease-out"
        style={{ transform: shared ? 'translateX(100%)' : 'translateX(0)' }} />
      {opt(false, Lock, 'Private', 'Only you can listen to your voice')}
      {opt(true, Globe, 'Public', 'Everyone who opens your take can hear you')}
    </div>
  )
}

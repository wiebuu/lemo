import { Crown, GraduationCap, MicVocal, Music2, UserRound } from 'lucide-react'
import { useAuth } from '../auth/firebase'
import { go, usePath } from '../pages/router'
import { LetterAvatar } from './LetterAvatar'
import { cx } from './ui'

/** The places in Lemody, the same everywhere: named links on computers, the tab bar on phones. */
const PLACES = [
  { href: '/', label: 'Sing', short: 'Sing', icon: Music2 },
  { href: '/practice', label: 'Learn', short: 'Learn', icon: GraduationCap },
  { href: '/voice', label: 'Your voice', short: 'Voice', icon: MicVocal },
  { href: '/top', label: 'Leaderboard', short: 'Leaderboard', icon: Crown },
]

/** One of the tab bar's own pages. */
export const isPlace = (path: string) => path === '/profile' || PLACES.some((p) => p.href === path)

/** Computers: where you are and where you can go, beside the wordmark. */
export function TopNav() {
  const path = usePath()
  return (
    <nav aria-label="Lemody" className="hidden sm:flex items-center gap-0.5 lg:gap-1 min-w-0">
      {PLACES.map(({ href, label, icon: Icon }) => {
        const on = path === href
        return (
          <a key={href} href={href} onClick={go} aria-current={on ? 'page' : undefined} title={label}
            className={cx('flex items-center gap-1.5 rounded-full px-2.5 lg:px-3 h-8 text-[13px] font-medium whitespace-nowrap transition-colors',
              on ? 'bg-sub-alt text-text' : 'text-sub hover:text-text')}>
            <Icon size={15} className={cx('md:hidden lg:block', on && 'text-main')} />
            <span className="hidden md:inline">{label}</span>
          </a>
        )
      })}
    </nav>
  )
}

/** Phones: the same places under the thumb, and you. (Not over a song: singing needs the whole screen.) */
export function TabBar({ className }: { className?: string }) {
  const path = usePath()
  const auth = useAuth()
  const user = auth.status === 'signed-in' ? auth.user : null
  const tab = (href: string, label: string, icon: (on: boolean) => React.ReactNode) => {
    const on = path === href
    return (
      <a key={href} href={href} onClick={go} aria-current={on ? 'page' : undefined}
        className={cx('flex flex-col items-center justify-end gap-1 pt-2 pb-1.5 text-[10.5px] font-medium leading-none transition-colors active:opacity-70', on ? 'text-text' : 'text-sub')}>
        {icon(on)}
        {label}
      </a>
    )
  }
  return (
    <nav aria-label="Lemody" className={cx('sm:hidden shrink-0 grid grid-cols-5 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)]', className)}>
      {PLACES.map(({ href, short, icon: Icon }) => tab(href, short, (on) => <Icon size={20} strokeWidth={on ? 2.2 : 1.8} className={on ? 'text-main' : ''} />))}
      {tab('/profile', 'You', (on) => (
        user?.photoURL ? <img src={user.photoURL} alt="" referrerPolicy="no-referrer" className={cx('w-5 h-5 rounded-full', on && 'ring-2 ring-main')} />
          : user ? <LetterAvatar name={user.displayName ?? user.email ?? '?'} className={cx('w-5 h-5 text-[10px]', on && 'ring-2 ring-main')} />
            : <UserRound size={20} strokeWidth={on ? 2.2 : 1.8} className={on ? 'text-main' : ''} />
      ))}
    </nav>
  )
}

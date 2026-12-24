import { ChallengeBadge } from './Challenge'
import { LetterAvatar } from './LetterAvatar'
import type { ReactNode } from 'react'
import { ArrowLeft, AudioLines, ChartColumn, CircleHelp, Crown, Ellipsis, ListMusic, LogOut, MicVocal, Music2, Settings, Shield, UserRound } from 'lucide-react'
import { signInWithGoogle, signOut, useAuth } from '../auth/firebase'
import { useCloud } from '../state/cloud'
import { useSong } from '../state/library'
import { LikeButton } from './Like'
import { ShareSongButton } from './ShareSong'
import { navigate } from '../pages/router'
import { studio } from '../state/studio'
import { Wordmark } from './Brand'
import { WiecodesCredit } from './Credit'
import { TopNav } from './Nav'
import { NotificationBell } from './Notifications'
import { IconToggle, Menu, MenuItem, Tip, useStudio, usePhone, cx } from './ui'

export type Panel = 'load' | 'settings' | 'lyrics' | 'fixlyrics' | 'tutorial' | 'calibrate' | null

/**
 * Two headers in one place. Looking for a song: the wordmark, where you can go, and your account.
 * A song open: the way back, the song's name, and what you can do with it.
 */
export function Header({ open }: { open: (p: Panel) => void }) {
  const s = useStudio()
  const phone = usePhone()
  const t = s.track
  const counts = useSong(t?.id)
  const signedIn = useAuth().status === 'signed-in' // a guest has no notifications or profile: no buttons for them
  const away = cx('flex items-center transition-all duration-500', s.session && 'opacity-0 pointer-events-none -translate-y-1')
  // below the notch / status bar when Lemody runs full screen (added to the home screen)
  const bar = 'w-full flex items-center pt-[max(0.625rem,calc(env(safe-area-inset-top)-0.25rem))] pb-1.5 sm:pt-[max(1rem,calc(env(safe-area-inset-top)-0.5rem))] sm:pb-3 short:pt-2 short:pb-1 shrink-0'
  const home = () => { open(null); studio.goHome() }

  if (t && phone)
    return (
      <header className={cx(bar, 'gap-1.5')}>
        {/* (not during a test: one stray tap would throw it away — Finish ends it) */}
        <button type="button" onClick={home} aria-label="all songs" disabled={s.session}
          className="disabled:opacity-25 w-9 h-9 -ml-2 shrink-0 rounded-full flex items-center justify-center text-sub active:bg-sub-alt active:text-text">
          <ArrowLeft size={20} />
        </button>
        <div className="flex-1 min-w-0 leading-tight">
          <div className="text-[15px] font-semibold tracking-tight text-text truncate">{t.title}</div>
          {s.challenge !== null ? <span className="mt-0.5 flex"><ChallengeBadge /></span> : t.artist && <div className="mt-0.5 text-[12px] text-sub truncate">{t.artist}</div>}
        </div>
        <div className={cx(away, 'shrink-0 gap-1')}>
          {counts && <LikeButton id={t.id} size={19} className="w-9 h-9 m-0! p-0! flex items-center justify-center" />}
          {counts && <ShareSongButton id={t.id} title={t.title} size={18} className="w-9 h-9 m-0! p-0! flex items-center justify-center" />}
          <span data-tour="help" className="flex -mr-2"><SongMenu open={open} /></span>
        </div>
      </header>
    )

  const account = (
    <div className={cx(away, 'shrink-0 justify-end')}>
      {t && counts && (
        <>
          <LikeButton id={t.id} size={18} className="w-8 h-8 m-0! p-0! flex items-center justify-center" />
          <ShareSongButton id={t.id} title={t.title} size={17} className="w-8 h-8 m-0! p-0! flex items-center justify-center" />
          <span aria-hidden className="w-px h-5 bg-line mx-1.5" />
        </>
      )}
      <IconToggle tip="Settings" label="settings" onClick={() => open('settings')}>
        <Settings size={18} />
      </IconToggle>
      <span data-tour="help" className="flex">
        <IconToggle tip="How Lemody works" label="how Lemody works" onClick={() => open('tutorial')}>
          <CircleHelp size={18} />
        </IconToggle>
      </span>
      {signedIn && <NotificationBell />}
      <div className="ml-2 flex items-center"><Account /></div>
    </div>
  )

  if (t)
    // the song in the exact middle, whatever stands on either side of it
    return (
      <header className={cx(bar, 'grid! grid-cols-[minmax(0,1fr)_minmax(0,auto)_minmax(0,1fr)] gap-4')}>
        <div className="flex items-center gap-2 min-w-0">
          <button type="button" onClick={home} className="shrink-0 h-8 flex items-center" aria-label="home" disabled={s.session}>
            <Wordmark />
          </button>
          <div className={away}>
            <button type="button" onClick={() => open('load')} aria-label="All songs"
              className="ml-1 flex items-center gap-1.5 rounded-full px-3 h-8 text-[13px] font-medium text-sub hover:text-text hover:bg-sub-alt transition-colors whitespace-nowrap">
              <Music2 size={16} /><span className="hidden lg:inline">All songs</span>
            </button>
          </div>
        </div>
        <div className="min-w-0 flex items-center gap-3">
          <div className="min-w-0 text-center leading-tight">
            <div className="text-[15px] font-semibold tracking-tight text-text truncate">{t.title}</div>
            {t.artist && <div className="mt-0.5 text-[12.5px] text-sub over-video truncate">{t.artist}</div>}
          </div>
          <ChallengeBadge />
        </div>
        {account}
      </header>
    )

  return (
    // no song open: the header is as wide as the page under it, so its two ends line up with it
    <header className={cx(bar, 'gap-2 sm:gap-4 sm:max-w-5xl sm:mx-auto')}>
      <button type="button" onClick={home} className="shrink-0 h-8 flex items-center" aria-label="home">
        <Wordmark />
      </button>
      <TopNav />
      <div className="flex-1" />
      {account}
    </header>
  )
}

/** Phones, a song open: everything else, by name, behind ⋯ */
function SongMenu({ open }: { open: (p: Panel) => void }) {
  const auth = useAuth()
  const item = (icon: ReactNode, label: string, run: () => void, close: () => void) => (
    <button type="button" onClick={() => { close(); run() }}
      className="w-full flex items-center gap-3 px-2.5 h-11 rounded-lg text-[14.5px] text-text active:bg-sub-alt">
      <span className="text-sub">{icon}</span>{label}
    </button>
  )
  return (
    <Menu tip="More" label="more" button={<Ellipsis size={20} />}>
      {(close) => (
        <>
          {item(<Music2 size={17} />, 'All songs', () => open('load'), close)}
          {item(<Crown size={17} />, 'Leaderboard', () => navigate('/top'), close)}
          {item(<Settings size={17} />, 'Settings', () => open('settings'), close)}
          {item(<CircleHelp size={17} />, 'How Lemody works', () => open('tutorial'), close)}
          {auth.status === 'signed-out' && item(<UserRound size={17} />, 'Sign in', () => void signInWithGoogle(), close)}
          {auth.status === 'signed-in' && item(<UserRound size={17} />, 'Your profile', () => navigate('/profile'), close)}
        </>
      )}
    </Menu>
  )
}

/** Who's signed in, and signing out — or, for a guest, signing in (to keep scores and songs). */
function Account() {
  const a = useAuth()
  const cloud = useCloud()
  if (a.status === 'signed-out')
    return (
      <Tip tip={a.error ?? 'Keep your scores and songs on any device'}>
        <button type="button" onClick={() => void signInWithGoogle()}
          className="shrink-0 rounded-full bg-main text-bg text-[13px] font-medium px-4 h-8 hover:opacity-90 active:scale-[.98]">
          Sign in
        </button>
      </Tip>
    )
  if (a.status !== 'signed-in') return null
  const u = a.user
  const sync =
    cloud.state === 'unavailable' ? 'Not saved to your account yet' : '' // (all well: nothing to say)
  return (
    <Menu
      tip="Your account"
      buttonClassName="p-0!"
      button={
        u.photoURL ? (
          <img src={u.photoURL} alt="" referrerPolicy="no-referrer" className="w-[30px] h-[30px] rounded-full" />
        ) : (
          <LetterAvatar name={u.displayName ?? u.email ?? '?'} className="w-[30px] h-[30px] text-[13px]" />
        )
      }
    >
      {(close) => (
        <>
          <div className="px-2 pt-1 pb-2">
            <div className="text-sm text-text truncate">{u.displayName ?? 'Signed in'}</div>
            <div className="text-[12px] text-sub truncate">{u.email}</div>
            {sync && (
              <Tip tip="Lemody can’t reach your account. Your scores are kept in this browser and go up when it’s back.">
                <div className="mt-1.5 text-[12px] flex items-center gap-1.5 text-error">
                  <span className="w-1.5 h-1.5 rounded-full bg-error" />{sync}
                </div>
              </Tip>
            )}
          </div>
          <MenuItem icon={<UserRound size={16} />} label="Your profile" onClick={() => { close(); navigate('/profile') }} />
          <MenuItem icon={<AudioLines size={16} />} label="Learn to sing" onClick={() => { close(); navigate('/practice') }} />
          <MenuItem icon={<MicVocal size={16} />} label="Your voice" onClick={() => { close(); navigate('/voice') }} />
          <MenuItem icon={<ListMusic size={16} />} label="Song requests" onClick={() => { close(); navigate('/coming') }} />
          <MenuItem icon={<ChartColumn size={16} />} label="Stats" onClick={() => { close(); navigate('/stats') }} />
          <MenuItem icon={<CircleHelp size={16} />} label="Help" onClick={() => { close(); navigate('/help') }} />
          <MenuItem icon={<Shield size={16} />} label="Privacy" onClick={() => { close(); navigate('/privacy') }} />
          <MenuItem icon={<LogOut size={16} />} label="Sign out" onClick={() => { close(); void signOut() }} />
          <div className="mt-1 pt-2 px-2 border-t border-line">
            <WiecodesCredit />
          </div>
        </>
      )}
    </Menu>
  )
}

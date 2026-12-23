import { ChallengeBadge } from './Challenge'
import { LetterAvatar } from './LetterAvatar'
import type { ReactNode } from 'react'
import { ArrowLeft, AudioLines, ChartColumn, CircleHelp, Crown, Ellipsis, ListMusic, LogOut, MicVocal, Music2, PencilLine, Settings, Shield, UserRound } from 'lucide-react'
import { signInWithGoogle, signOut, useAuth } from '../auth/firebase'
import { useCloud } from '../state/cloud'
import { useSong } from '../state/library'
import { SongCounts } from './SongCounts'
import { LikeButton } from './Like'
import { ShareSongButton } from './ShareSong'
import { navigate } from '../pages/router'
import { countsLine } from '../lib/library'
import { studio } from '../state/studio'
import { Wordmark } from './Brand'
import { DjIcon } from './DjIcon'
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
  const bar = 'w-full flex items-center pt-[max(0.75rem,calc(env(safe-area-inset-top)-0.5rem))] pb-1.5 sm:pt-[max(1.25rem,calc(env(safe-area-inset-top)-0.5rem))] sm:pb-3 shrink-0'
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
          <div className="mt-0.5 text-[11.5px] text-sub truncate">{t.artist || (counts && countsLine(counts)) || '\u00a0'}</div>
        </div>
        <div className={cx(away, 'shrink-0 gap-3.5')}>
          {counts && <LikeButton id={t.id} size={18} />}
          {counts && <ShareSongButton id={t.id} title={t.title} size={17} />}
          <span data-tour="help" className="flex -mr-1.5"><SongMenu open={open} /></span>
        </div>
      </header>
    )

  return (
    // no song open: the header is as wide as the page under it, so its two ends line up with it
    <header className={cx(bar, 'gap-2 sm:gap-4', !t && 'sm:max-w-5xl sm:mx-auto')}>
      <button type="button" onClick={home} className="shrink-0 h-8 flex items-center" aria-label="home">
        <Wordmark />
      </button>
      {t ? (
        <nav aria-label="song" className={cx(away, 'gap-0.5 ml-1')}>
          <NavButton icon={<Music2 size={16} />} label="All songs" tip="Pick another song" onClick={() => open('load')} />
          <NavButton icon={<PencilLine size={16} />} label="Edit lyrics" tip="Lyrics & breath marks" onClick={() => open('lyrics')} />
          <NavButton icon={<Crown size={16} />} label="Leaderboard" tip="Today’s best singers" onClick={() => navigate('/top')} />
        </nav>
      ) : (
        <TopNav />
      )}
      <div className="flex-1" />
      {t && (
        <div className="min-w-0 flex items-center gap-3">
          <ChallengeBadge />
          <Tip className="min-w-0" tip={<><SongCounts song={counts} />{`Melody from: ${t.melodySource}`}</>}>
            <div className="min-w-0 text-right leading-tight">
              <div className="text-[15px] font-semibold tracking-tight text-text truncate">{t.title}</div>
              <div className="mt-0.5 text-[12px] text-sub truncate">
                {[t.artist, counts && countsLine(counts)].filter(Boolean).join(' · ')}
              </div>
            </div>
          </Tip>
          {counts && <LikeButton id={t.id} size={16} className="shrink-0" />}
          {counts && <ShareSongButton id={t.id} title={t.title} size={16} className="shrink-0" />}
        </div>
      )}
      <div className="flex items-center shrink-0">
        {!phone && (
          <Tip tip={s.settings.disco ? 'Disco lights · on' : 'Disco lights'}>
            <button type="button" aria-label="disco lights" aria-pressed={s.settings.disco}
              onClick={() => studio.updateSettings({ disco: !s.settings.disco })}
              className="p-[2.5px] mr-[3.5px] shrink-0 transition-transform hover:scale-110 active:scale-95">
              <DjIcon on={s.settings.disco} beating={!s.playing} size={24} />
            </button>
          </Tip>
        )}
        <div className={away}>
          <IconToggle tip="Settings" label="settings" onClick={() => open('settings')}>
            <Settings size={phone ? 19 : 17} />
          </IconToggle>
          <span data-tour="help" className="flex">
            <IconToggle tip="How Lemody works" label="how Lemody works" onClick={() => open('tutorial')}>
              <CircleHelp size={phone ? 19 : 17} />
            </IconToggle>
          </span>
          {signedIn && <NotificationBell />}
        </div>
        <div className="ml-1.5 flex items-center">
          <Account />
        </div>
      </div>
    </header>
  )
}

/** One of the song header's places: an icon, and its name where there's room. */
function NavButton({ icon, label, tip, onClick }: { icon: ReactNode; label: string; tip: string; onClick: () => void }) {
  return (
    <Tip tip={tip}>
      <button type="button" onClick={onClick} aria-label={label}
        className="flex items-center gap-1.5 rounded-full px-2 xl:px-3 h-8 text-[13px] font-medium text-sub hover:text-text hover:bg-sub-alt transition-colors whitespace-nowrap">
        {icon}<span className="hidden xl:inline">{label}</span>
      </button>
    </Tip>
  )
}

/** Phones, a song open: everything else, by name, behind ⋯ */
function SongMenu({ open }: { open: (p: Panel) => void }) {
  const auth = useAuth()
  const item = (icon: ReactNode, label: string, run: () => void, close: () => void) => (
    <button type="button" onClick={() => { close(); run() }}
      className="w-full flex items-center gap-3 px-2.5 h-11 rounded-lg text-[14px] text-text active:bg-sub-alt">
      <span className="text-sub">{icon}</span>{label}
    </button>
  )
  return (
    <Menu tip="More" label="more" button={<Ellipsis size={20} />}>
      {(close) => (
        <>
          {item(<Music2 size={17} />, 'Pick another song', () => open('load'), close)}
          {item(<PencilLine size={17} />, 'Edit lyrics', () => open('lyrics'), close)}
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
      <Tip tip={a.error ?? "Keep your scores, songs and settings, on any device"}>
        <button type="button" onClick={() => void signInWithGoogle()}
          className="shrink-0 rounded-full bg-main text-bg text-[13px] font-medium px-4 h-8 hover:opacity-90 active:scale-[.98]">
          Sign in
        </button>
      </Tip>
    )
  if (a.status !== 'signed-in') return null
  const u = a.user
  const sync =
    cloud.state === 'synced' ? 'saved to your account'
      : cloud.state === 'syncing' ? 'saving to your account…'
        : cloud.state === 'unavailable' ? 'not syncing — saved in this browser for now'
          : ''
  return (
    <Menu
      tip={u.email ?? 'Your account'}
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
            <div className="text-[11px] text-sub truncate">{u.email}</div>
            {sync && (
              <Tip tip={cloud.state === 'unavailable' ? `Your settings, song list and scores can't reach the database (${cloud.message ?? 'unknown error'}). They're kept in this browser and upload when it's back.` : 'Your settings, song list and scores follow you to any device you sign in on.'}>
                <div className={cx('mt-1.5 text-[11px] flex items-center gap-1.5', cloud.state === 'unavailable' ? 'text-error' : 'text-sub')}>
                  <span className={cx('w-1.5 h-1.5 rounded-full', cloud.state === 'unavailable' ? 'bg-error' : cloud.state === 'syncing' ? 'bg-sub' : 'bg-main')} />
                  {sync}
                </div>
              </Tip>
            )}
          </div>
          <MenuItem icon={<UserRound size={14} />} label="profile" tip="Your activity, time singing and every test." onClick={() => { close(); navigate('/profile') }} />
          <MenuItem icon={<AudioLines size={14} />} label="singing course" tip="Learn to hit a note and hold it in tune." onClick={() => { close(); navigate('/practice') }} />
          <MenuItem icon={<MicVocal size={14} />} label="your voice" tip="Your voice type and the songs that fit it." onClick={() => { close(); navigate('/voice') }} />
          <MenuItem icon={<ListMusic size={14} />} label="song requests" tip="Songs people asked for — help add one." onClick={() => { close(); navigate('/coming') }} />
          <MenuItem icon={<ChartColumn size={14} />} label="stats" tip="Lemody in numbers, live." onClick={() => { close(); navigate('/stats') }} />
          <MenuItem icon={<CircleHelp size={14} />} label="help & questions" tip="Answers to common questions." onClick={() => { close(); navigate('/help') }} />
          <MenuItem icon={<Shield size={14} />} label="privacy" tip="What Lemody keeps, and what it never does." onClick={() => { close(); navigate('/privacy') }} />
          <MenuItem icon={<LogOut size={14} />} label="sign out" tip="Sign out of Lemody on this device." onClick={() => { close(); void signOut() }} />
          <div className="mt-1 pt-2 px-2 border-t border-line">
            <WiecodesCredit />
          </div>
        </>
      )}
    </Menu>
  )
}

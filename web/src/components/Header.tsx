import { ChallengeBadge } from './Challenge'
import { AudioLines, ChartColumn, MicVocal, ArrowRight, CircleHelp, Crown, Info, ListMusic, LogOut, Music2, PencilLine, Settings, Shield, UserRound } from 'lucide-react'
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
import { NotificationBell } from './Notifications'
import { IconToggle, Menu, MenuItem, Tip, useStudio, usePhone, cx } from './ui'

export type Panel = 'load' | 'settings' | 'lyrics' | 'fixlyrics' | 'tutorial' | 'calibrate' | null

export function Header({ open }: { open: (p: Panel) => void }) {
  const s = useStudio()
  const phone = usePhone()
  const t = s.track
  const counts = useSong(t?.id)
  const signedIn = useAuth().status === 'signed-in' // a guest has no notifications or profile: no buttons for them
  return (
    // below the notch / status bar when Lemody runs full screen (added to the home screen)
    // big screens, no song open: the header is only a little wider than the page under it,
    // so its two ends don't drift to the far edges of the window
    <header className={cx('w-full flex items-center gap-2 sm:gap-4', !t && 'lg:max-w-5xl lg:mx-auto', 'pt-[max(0.75rem,calc(env(safe-area-inset-top)-0.5rem))] pb-1.5 sm:pt-[max(1.25rem,calc(env(safe-area-inset-top)-0.5rem))] sm:pb-3 shrink-0')}>
      <button type="button" onClick={() => { open(null); studio.goHome() }} className="shrink-0" aria-label="home">
        <Wordmark />
      </button>
      <nav className={cx('flex items-center ml-1 sm:ml-3 transition-all duration-500', s.session && 'opacity-0 pointer-events-none -translate-y-1')}>
        {t && (
          <IconToggle tip="Load a song" onClick={() => open('load')}>
            <Music2 size={17} />
          </IconToggle>
        )}
        <IconToggle tip="Lyrics & breath marks" onClick={() => open('lyrics')} disabled={!t} why="Load a song first.">
          <PencilLine size={17} />
        </IconToggle>
        <IconToggle tip="Leaderboard" onClick={() => navigate('/top')}>
          <Crown size={17} />
        </IconToggle>
        {/* phones: no room for every icon (Stats is in the footer) */}
        {!phone && (
          <IconToggle tip="Stats" onClick={() => navigate('/stats')}>
            <ChartColumn size={17} />
          </IconToggle>
        )}
        <IconToggle tip="Settings" onClick={() => open('settings')}>
          <Settings size={17} />
        </IconToggle>
        <IconToggle tip="How Lemody works" label="how Lemody works" onClick={() => open('tutorial')}>
          <Info size={17} />
        </IconToggle>
      </nav>
      <div className="flex-1" />
      {t && (
        <div className="min-w-0 hidden sm:flex items-center gap-3">
          <ChallengeBadge />
          <Tip className="min-w-0" tip={<><SongCounts song={counts} />{`Melody from: ${t.melodySource}`}</>}>
            <div className="min-w-0 text-right leading-tight">
              <div className="text-sm font-medium text-text truncate">{t.title}</div>
              <div className="text-[11px] text-sub truncate tracking-wide">
                {[t.artist, counts && countsLine(counts)].filter(Boolean).join(' · ')}
              </div>
            </div>
          </Tip>
          {counts && <LikeButton id={t.id} size={15} className="shrink-0" />}
          {counts && <ShareSongButton id={t.id} title={t.title} size={15} className="shrink-0" />}
        </div>
      )}
      {/* the right-hand icons sit as close together as the nav on the left */}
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
        <div className={cx('flex items-center transition-all duration-500', s.session && 'opacity-0 pointer-events-none -translate-y-1')}>
          {/* phones: no room for it (the course is in the account menu and on the home screen) */}
          {!phone && <CourseButton />}
          {signedIn && (
            <>
              <NotificationBell />
              <IconToggle tip="Your profile" onClick={() => navigate('/profile')}>
                <UserRound size={17} />
              </IconToggle>
            </>
          )}
        </div>
        {/* every icon is 12px from the next, as in the nav on the left */}
        <div className="ml-1.5 flex items-center">
          <Account />
        </div>
      </div>
    </header>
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
          className="shrink-0 rounded-full bg-main text-bg text-xs font-medium px-3.5 py-1.5 hover:opacity-90 active:scale-[.98]">
          sign in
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
  const initial = (u.displayName ?? u.email ?? '?').trim().charAt(0).toUpperCase()
  return (
    <Menu
      tip={u.email ?? 'Your account'}
      buttonClassName="p-0!"
      button={
        u.photoURL ? (
          <img src={u.photoURL} alt="" referrerPolicy="no-referrer" className="w-[26px] h-[26px] rounded-full" />
        ) : (
          <span className="w-[26px] h-[26px] rounded-full bg-sub-alt text-text text-xs flex items-center justify-center">{initial}</span>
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

/** How far into the singing course you are (kept in this browser by the course). */
function courseProgress(): number {
  try {
    return Object.keys(JSON.parse(localStorage.getItem('lemody.course') ?? '{}').best ?? {}).length
  } catch {
    return 0
  }
}

/** The way into the singing course: its own colour, so it reads as a place to go, not one more setting. */
function CourseButton() {
  const done = courseProgress()
  return (
    <div className="flex">
      <Tip preview={<CoursePreview />} tip={
        <span className="block">
          <b className="font-semibold">Singing course</b>
          <span className="block opacity-75 mt-0.5">{done ? `${done} ${done === 1 ? 'lesson' : 'lessons'} done — pick up where you left off.` : 'Learn to hit a note and hold it in tune, one note at a time.'}</span>
          <span className="flex items-center gap-1 mt-1.5 font-medium">{done ? 'Continue' : 'Start lesson 1'} <ArrowRight size={11} /></span>
        </span>
      }>
        <button type="button" onClick={() => navigate('/practice')} aria-label="singing course"
          className="group p-1.5 shrink-0 rounded-md transition-all active:scale-90">
          <AudioLines size={17} className="text-flat transition-transform group-hover:scale-110" />
        </button>
      </Tip>
    </div>
  )
}

/** A tiny lesson: the scale as steps, and a voice line landing on the lit one. */
function CoursePreview() {
  const steps = [0, 2, 4, 5, 7, 9, 11, 12]
  return (
    <svg viewBox="0 0 200 64" className="w-full h-16 block" aria-hidden>
      {steps.map((s, i) => {
        const h = 10 + s * 3.6
        const lit = i === 4
        return <rect key={s} x={4 + i * 24.5} y={62 - h} width="21" height={h} rx="3"
          fill="var(--main)" fillOpacity={lit ? 0.3 : 0.08} stroke={lit ? 'var(--main)' : 'none'} strokeWidth="1" />
      })}
      <path d={`M4 ${62 - (10 + 2 * 3.6)} C 40 ${62 - 12} 70 ${62 - 44} 100 ${62 - (10 + 7 * 3.6)} L 196 ${62 - (10 + 7 * 3.6)}`}
        fill="none" stroke="var(--voice)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

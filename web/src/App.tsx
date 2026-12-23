import { applyTint } from './lib/tint'
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { early } from './lib/staleBuild'
import { detectOutput, onOutputChange } from './audio/output'
import { ConfigBar } from './components/ConfigBar'
import { Graph } from './components/Graph'
import { Header, type Panel } from './components/Header'
import { LiveStats } from './components/LiveStats'
import { LoadPanel } from './components/LoadPanel'
import { takeChallenge, takeLinkedSong } from './lib/linkedSong'
import { adminView } from './lib/adminView'
import { FocusLyrics, Lyrics } from './components/Lyrics'
import { PlayerBar } from './components/PlayerBar'
import { ResultsPanel, VoiceSwitch } from './components/Results'
import { BusyCard, cx, Modal, Tip, usePhone, useStudio } from './components/ui'
import { Keyboard } from 'lucide-react'
import { useLyricsPinch, ViewControls } from './components/ViewControls'
import { ErrorBoundary } from './components/ErrorBoundary'
import { studio } from './state/studio'
import { TopCelebration } from './components/TopCelebration'
import { LikeAsk } from './components/Like'
import { SignInAsk } from './components/SignInAsk'
import { TopConsent } from './components/TopConsent'
import { askToSaveResultsOnce } from './state/signInAsk'
import { signedIn, useAuth } from './auth/firebase'
import { firstVisitWelcome, freshAccount } from './state/welcome'
import { apologyDue } from './state/apology'
import { Tour } from './components/Tour'
import { useTour } from './state/tour'
import { ChallengeBadge } from './components/Challenge'
import { TabBar } from './components/Nav'
import { NotificationPopup } from './components/Notifications'
import { shareable } from './components/ShareSong'
import { VideoBackground } from './components/VideoBackground'
import { PreviewWindow } from './components/PreviewWindow'

// Opened now and then: each loads the first time it's needed, not with the app.
const HeadphoneNote = lazy(early(() => import('./components/HeadphoneNote').then((m) => ({ default: m.HeadphoneNote }))))
const Calibration = lazy(early(() => import('./components/Calibration').then((m) => ({ default: m.Calibration }))))
const LyricsEditor = lazy(early(() => import('./components/LyricsEditor').then((m) => ({ default: m.LyricsEditor }))))
const FixLyrics = lazy(early(() => import('./components/FixLyrics').then((m) => ({ default: m.FixLyrics }))))
const SettingsPanel = lazy(early(() => import('./components/SettingsPanel').then((m) => ({ default: m.SettingsPanel }))))
const Disco = lazy(early(() => import('./components/Disco').then((m) => ({ default: m.Disco }))))
const Apology = lazy(() => import('./components/Apology').then((m) => ({ default: m.Apology })))
const Welcome = lazy(early(() => import('./components/Welcome').then((m) => ({ default: m.Welcome }))))

export default function App() {
  const s = useStudio()
  const phone = usePhone()
  const [panel, setPanel] = useState<Panel>(null)
  const headphones = useHeadphoneNotice(s.session)
  const close = useCallback(() => setPanel(null), [])
  const results = !!s.lastResult && !s.session
  // a guest's first result this visit: once, ask them to sign in and keep their results
  // (not over today's top note, which asks the same)
  useEffect(() => {
    if (!s.lastResult || s.session || s.viewing || signedIn()) return
    const t = setTimeout(() => !signedIn() && !studio.snap.topRank && askToSaveResultsOnce(), 1800)
    return () => clearTimeout(t)
  }, [s.lastResult]) // eslint-disable-line react-hooks/exhaustive-deps
  const lyricsOnly = s.settings.lyricsOnly
  // the welcome guide: a first visit (before any song), and once more for a brand-new account
  const authNow = useAuth()
  const [welcome, setWelcome] = useState<{ fresh: boolean; name?: string } | null>(null)
  useEffect(() => {
    if (welcome || s.track) return
    if (firstVisitWelcome(s.settings)) {
      const t = setTimeout(() => setWelcome({ fresh: false }), 700)
      return () => clearTimeout(t)
    }
  }, [s.track, s.settings.welcomeDone]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const f = freshAccount(authNow)
    if (f) setWelcome({ fresh: true, name: f.name })
  }, [authNow.status]) // eslint-disable-line react-hooks/exhaustive-deps
  const closeWelcome = useCallback(() => {
    setWelcome(null)
    studio.updateSettings({ welcomeDone: true, tutorialDone: true }) // the song tutorial would only repeat it
  }, [])
  // the note about the new look (three days): every visit, guests too, after the welcome guide
  const [apology, setApology] = useState(false)
  const welcomePending = firstVisitWelcome(s.settings) && !s.track
  const [apologyOn] = useState(() => apologyDue() && location.pathname === '/')
  const touring = useTour() !== null // the guided tour (from "Show me around") finishes first
  useEffect(() => {
    if (!apologyOn || welcome || welcomePending || touring || !apologyDue()) return
    const t = setTimeout(() => !studio.snap.session && setApology(true), 500)
    return () => clearTimeout(t)
  }, [apologyOn, welcome, welcomePending, touring])
  // ocean until a signed-in singer picks a theme: signing in brings theirs, signing out ocean back
  const authStatus = useAuth().status
  useEffect(() => {
    if (authStatus === 'signed-in' || authStatus === 'signed-out') studio.applyAccountTheme()
  }, [authStatus])

  useEffect(() => {
    document.documentElement.dataset.theme = s.settings.theme
    document.documentElement.dataset.mode = s.settings.mode
    // the phone's status bar / browser chrome follows the background
    applyTint(s.settings.tint, s.settings.mode)
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
    if (bg) document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg)
  }, [s.settings.theme, s.settings.mode, s.settings.tint])

  useEffect(() => () => studio.dispose(), [])

  // the address bar is the song's practice link while a library song is open (copy it, or reload to come back)
  const songId = s.track?.id
  useEffect(() => {
    if (location.pathname !== '/') return
    const want = songId && shareable(songId) ? `/?song=${encodeURIComponent(songId)}` : '/'
    if (location.pathname + location.search !== want) history.replaceState(history.state, '', want)
  }, [songId])

  // came from a song page (/sing/…): open that song
  useEffect(() => {
    const admin = adminView() // the admin panel opened a take from today's top
    if (admin) {
      history.replaceState(null, '', '/')
      void studio.openTopTake(admin.take)
      return
    }
    const id = takeLinkedSong()
    const beat = takeChallenge()
    if (id) studio.loadAnalyzed(id).then(() => beat && studio.setChallenge(Number(beat)), () => {})
  }, [])

  useEffect(() => {
    if (s.track && !s.settings.tutorialDone) {
      setPanel('tutorial')
      studio.updateSettings({ tutorialDone: true })
    }
  }, [s.track, s.settings.tutorialDone])

  useEffect(() => {
    // Keyboard ownership: runs in the capture phase, before any focused element.
    // Only the shortcuts below do anything — a focused button or slider never
    // reacts to space/enter/tab/arrows on its own. Dialogs handle their own keys.
    const SHORTCUTS: Record<string, (e: KeyboardEvent) => void> = {
      ' ': () => studio.togglePlay(),
      tab: () => {
        studio.restartPhrase()
        if (!studio.snap.playing) studio.togglePlay()
      },
      arrowleft: (e) => (e.shiftKey ? studio.seek(studio.heardTime() - 5) : studio.seekPhrase(-1)),
      arrowright: (e) => (e.shiftKey ? studio.seek(studio.heardTime() + 5) : studio.seekPhrase(1)),
      l: () => studio.toggleLoop(),
      m: () => studio.toggleMic(),
      t: () => studio.toggleTest(),
      n: () => studio.snap.mic === 'on' && studio.toggleMute(),
      b: () => studio.addBreath(),
      v: () => studio.toggleListenSource(),
    }
    const SWALLOW = new Set([' ', 'enter', 'tab', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'home', 'end', 'pageup', 'pagedown'])

    const onKey = (e: KeyboardEvent) => {
      if (panel || location.pathname !== '/') return // a dialog or a site page (About, Help …) is open
      const el = e.target as HTMLElement
      if (el.closest?.('input:not([type=range]), textarea, select, [contenteditable="true"]')) {
        if (e.key === 'Escape') el.blur()
        return // typing in a text field
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return // system combos (zoom is blocked separately)
      const k = e.key.toLowerCase()
      if (k === 'escape') {
        e.preventDefault()
        if (studio.snap.session) return studio.endSession()
        return studio.leaveReview()
      }
      const run = studio.snap.track ? SHORTCUTS[k] : undefined
      if (run || SWALLOW.has(k)) {
        e.preventDefault()
        e.stopPropagation()
        ;(document.activeElement as HTMLElement | null)?.blur?.()
      }
      if (!run) return
      // Holding a key shouldn't flicker play/pause or toggles; only shift+arrow seeking repeats.
      if (e.repeat && !(e.shiftKey && k.startsWith('arrow'))) return
      run(e)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [panel])

  return (
    // The studio fits exactly one screen (no page scrolling): the graph takes the
    // space that's left. The start screen can scroll (long library lists).
    <div className={cx('relative isolate flex flex-col max-w-[1500px] mx-auto px-4 sm:px-10', s.track ? 'h-dvh min-h-[420px] [@media(pointer:fine)]:min-h-[540px] overflow-hidden' /* phones: never taller than the screen, or the player hangs off the bottom */ : 'h-dvh min-h-[480px] overflow-hidden')}>
      {/* the song's own video: the whole screen behind everything on a computer, fitted to the width on a phone */}
      {/* computer: the video is the whole screen's backdrop (in the results it is off: you hear your take with Lemody's own copy of the music) */}
      {s.track && !phone && studio.pictures && <VideoBackground pictures={studio.pictures} visible={!!s.caps?.embed} phone={false} />}
      <Header open={setPanel} />

      {s.track ? (
        <main className={cx('flex-1 min-h-0 flex flex-col py-1', phone ? 'gap-1.5' : 'gap-3')}>
          {/* Options only in practice: they fold away during a test and on the results. */}
          <div className="fold relative z-10" data-closed={s.session || !!s.lastResult}>
            <div>
              {/* the settings bar and, right beside it, the view (lyrics size, graph / lyrics only)
                  in its own pill: centred together */}
              <div className="pt-1.5 sm:pt-4 pb-0.5 sm:pb-1 flex justify-center">
                {/* one soft pill behind the whole bar: a faint fill, no border (phones: the full width, each tool a thumb wide) */}
                <div data-tour="settings-bar" className="w-full sm:w-auto min-w-0 flex items-center rounded-2xl sm:rounded-full bg-sub-alt/60 px-1.5 sm:p-1">
                  <ErrorBoundary label="settings bar"><ConfigBar><ViewControls /></ConfigBar></ErrorBoundary>
                </div>
              </div>
            </div>
          </div>
          <ErrorBoundary label="live readout">
            {/* while singing the big note readout needs the room: the name steps aside */}
            <LiveStats big={s.session} center={phone && !s.session ? (results ? (s.canReplay ? <VoiceSwitch /> : undefined) : (
              <ChallengeBadge /> // phones: a friend's score to beat (computers: beside the song's name)
            )) : undefined} />
          </ErrorBoundary>
          {/* phones: the video above the graph */}
          {phone && studio.pictures && <VideoBackground pictures={studio.pictures} visible={!!s.caps?.embed} phone compact={results} />}
          {/* phones: a little air between the song's name and the graph */}
          <div className={cx('relative flex-1 min-h-0 flex flex-col', phone && 'pt-4', phone && results && 'pb-2' /* phones' results: the graph takes the room, with a little air below */)}>
            <ErrorBoundary label="graph">
              <Graph onImport={() => setPanel('load')} hidden={lyricsOnly} overlay={lyricsOnly && (
                <PinchLyrics className={cx('fade-in absolute inset-0 flex items-center justify-center', !results && 'pb-[10vh]')} /* a little above the middle reads better — not on the results, whose panel already sits below */>
                  <FocusLyrics onFix={() => setPanel('fixlyrics')} />
                </PinchLyrics>
              )} />
            </ErrorBoundary>
          </div>
          {/* the song played to its end: one banner here, under the graph (it makes room; nothing is covered) */}
          {/* slot under the graph: the results panel after a test, or the lyrics — as tall as the
              lyrics need at their size (each row keeps its own room, so nothing overlaps) */}
          <div className={cx('shrink-0 flex flex-col justify-center',
            results ? (phone ? 'pt-1 pb-0.5' : 'py-3') /* just as tall as the scores need, down by the player */ : lyricsOnly ? 'h-0 overflow-hidden' : phone ? 'min-h-[2.75rem] py-0.5' : 'min-h-[4.5rem] py-3')}>
            <ErrorBoundary label="results">
              {results ? <ResultsPanel /> : lyricsOnly ? null : (
                // back from lyrics only: shown once the slot has opened again, never spilling over the player
                <PinchLyrics data-tour="lyrics" className="lyrics-return flex-1 min-h-0 flex flex-col justify-center">
                  <Lyrics onEdit={() => setPanel('lyrics')} onFix={() => setPanel('fixlyrics')} big={s.session} />
                </PinchLyrics>
              )}
            </ErrorBoundary>
          </div>
        </main>
      ) : (
        <main className="flex-1 min-h-0 flex flex-col">
          <LoadPanel inline onDone={() => {}} />
        </main>
      )}

      {s.track && <ErrorBoundary label="player"><PlayerBar /></ErrorBoundary>}

      {/* the start screen's links are at the end of its page */}
      {s.track && (
        <footer className="hidden sm:flex justify-center text-sub sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] text-[11px] shrink-0">
          <Tip wide tip={
            <span className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              {[['space', 'play / pause'], ['tab', 'try the phrase again'], ['← →', 'previous / next phrase'], ['L', 'loop phrase'], ['M', 'microphone on / off'], ['N', 'mute'], ['B', 'breath mark'], ['T', 'start / end a test'], ['V', 'results: your cover / the song'], ['Esc', 'end the test · close the results']].map(([k, v]) => (
                <span key={k} className="contents"><b>{k}</b><span>{v}</span></span>
              ))}
            </span>
          }>
            {/* keyboard shortcuts: only where there's a keyboard (not on phones) */}
            <span className="p-1 hidden [@media(pointer:fine)]:inline-flex"><Keyboard size={15} /></span>
          </Tip>
        </footer>
      )}
      {/* phones: with a song open, only the room the phone's own home bar needs; else the places */}
      {s.track ? <div className="sm:hidden shrink-0 h-[max(0.4rem,env(safe-area-inset-bottom))]" /> : <TabBar className="-mx-4" />}

      <TopCelebration />
      <PreviewWindow />

      <LikeAsk />
      <SignInAsk />
      <TopConsent />
      {!s.session && <NotificationPopup />}
      {s.toast && (
        <div key={s.toast.id} className="toast-in fixed top-[max(4rem,calc(env(safe-area-inset-top)+3.25rem))] sm:top-20 left-1/2 -translate-x-1/2 z-40 w-max max-w-[min(92vw,30rem)] text-center modal-card text-text text-[13px] leading-snug rounded-2xl px-4 py-2 shadow-xl pointer-events-none">
          {s.toast.text}
        </div>
      )}
      {s.busy && !s.track && (
        <div className="overlay-in fixed inset-0 z-40 flex items-center justify-center bg-bg/70">
          <BusyCard label={s.busy} progress={s.busyProgress} detail={s.busyDetail} />
        </div>
      )}
      <Suspense fallback={null}>
        {headphones.show && <HeadphoneNote onClose={headphones.close} />}
        {apology && !welcome && <Apology onClose={() => setApology(false)} />}
        {welcome && <Welcome fresh={welcome.fresh} name={welcome.name} onClose={closeWelcome} />}
        <Tour />
        {s.settings.disco && s.track && !phone && <Disco />}
      </Suspense>
      {(s.error || s.micError) && (
        <button
          type="button"
          onClick={() => studio.clearError()}
          className="fade-in fixed bottom-5 left-4 right-4 sm:left-auto sm:right-5 sm:max-w-sm text-left text-xs bg-sub-alt text-error rounded-md px-4 py-3 z-40"
        >
          {s.error ?? s.micError}
          <span className="block text-sub mt-1">tap to dismiss</span>
        </button>
      )}

      {panel === 'load' && (
        <Modal title="load a song" onClose={close} wide>
          <LoadPanel onDone={close} />
        </Modal>
      )}
      <Suspense fallback={<PanelLoading />}>
      {panel === 'settings' && <SettingsPanel onClose={close} onCalibrate={() => setPanel('calibrate')} onTutorial={() => setPanel('tutorial')} />}
      {panel === 'lyrics' && s.track && <LyricsEditor onClose={close} />}
      {panel === 'fixlyrics' && s.track && <FixLyrics onClose={close} onEditor={() => setPanel('lyrics')} />}
      {panel === 'tutorial' && <Suspense fallback={null}><Welcome onClose={close} /></Suspense>}
      {panel === 'calibrate' && <Calibration onClose={() => setPanel('settings')} />}
      </Suspense>
    </div>
  )
}

/** Lyrics that can be pinched (or ⌘ / ctrl + scrolled) bigger or smaller. */
function PinchLyrics({ className, children, 'data-tour': tour }: { className: string; children: ReactNode; 'data-tour'?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useLyricsPinch(ref)
  return <div ref={ref} data-tour={tour} className={className} style={{ touchAction: 'none' }}>{children}</div>
}

/** Once per visit: has the first test checked where the sound goes? */
let outputChecked = false

/**
 * The first test after opening the site: if the sound is going to the speaker, a short
 * note says earphones work best. Nothing to answer, the music keeps playing, and it's
 * not shown again this visit. Phones that don't say where the sound goes (iPhones)
 * get no note rather than a guess.
 */
function useHeadphoneNotice(session: boolean) {
  const [show, setShow] = useState(false)
  const close = useCallback(() => setShow(false), [])

  useEffect(() => {
    if (!session || outputChecked) return
    outputChecked = true
    let live = true
    void detectOutput().then((kind) => live && kind === 'speaker' && setShow(true))
    return () => {
      live = false
    }
  }, [session])

  // earphones plugged in while it shows → it goes away
  useEffect(
    () => (show ? onOutputChange(() => void detectOutput().then((kind) => kind === 'headphones' && setShow(false))) : undefined),
    [show],
  )

  return { show, close }
}

/** While a window's code arrives (first open only, a moment): a small spinner, no jump. */
function PanelLoading() {
  return (
    <div className="overlay-in fixed inset-0 z-50 bg-black/40 flex items-center justify-center" role="status" aria-label="loading">
      <span className="eq"><span /><span /><span /></span>
    </div>
  )
}

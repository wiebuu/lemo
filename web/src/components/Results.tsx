import { levelName } from './levels'
import type { ReactNode } from 'react'
import { early, prefetch } from '../lib/staleBuild'
import { StageToggle } from './ViewControls'
import { SaveScores, TopRow, topRowShown } from './TopCelebration'
import { lazy, Suspense, useState } from 'react'
import { Crown, Download, Loader2, MicVocal, Music2, Share2, SlidersHorizontal, X } from 'lucide-react'
const loadShareCard = prefetch(() => import('../lib/shareCard'))
const VoiceFxPanel = lazy(early(() => import('./VoiceFxPanel').then((m) => ({ default: m.VoiceFxPanel }))))
import { ChallengeBadge } from './Challenge'
import { showOnTop } from '../pages/topPlace'
import { SingerName, SingerPhoto } from './SingerName'
import { availableAspects, reviewNotes, type ReviewAspect } from '../lib/review'
import { formatTime } from '../lib/music'
import type { Evaluation, MetricResult } from '../lib/evaluation'
import type { MetricKey } from '../lib/types'
import { studio } from '../state/studio'
import { centsInWords, cx, Tip, usePhone, useStudio } from './ui'
import { navigate } from '../pages/router'

// Every score keeps its full precision (rankings compare the exact numbers); only the main,
// overall score is shown with two decimals — the others as whole percents.
const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`)
const pct2 = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${(v * 100).toFixed(2)}%`)
const ORDER: MetricKey[] = ['shape', 'harmony', 'rhythm', 'tone', 'attack', 'stability', 'dynamics', 'exact']
const SHORT: Record<MetricKey, string> = { shape: 'melody', harmony: 'in key', rhythm: 'rhythm', tone: 'tone', attack: 'attack', stability: 'steady', dynamics: 'dynamics', exact: 'exact notes' }
const ABOUT: Record<MetricKey, string> = {
  shape: 'Did your voice go up and down like the melody? Your key doesn’t matter here.',
  harmony: 'Were you in tune with the music? Singing an octave up or down is fine; any other key clashes with the backing.',
  tone: 'How clean your voice sounded. Breathy, raspy or strained singing scores lower. (A noisy room or weak mic lowers it too.)',
  attack: 'Did you land straight on each note, or slide / scoop up into it?',
  rhythm: 'Did you come in on time and leave the gaps empty?',
  stability: 'How steady your long notes were. Vibrato is fine.',
  dynamics: 'Did you sing softer and stronger where the original does?',
  exact: 'Did you hit the original singer’s actual notes?',
}
/** Clicking a score shows that aspect on the graph. */
const ASPECT_OF: Record<MetricKey, ReviewAspect> = { shape: 'pitch', harmony: 'key', tone: 'tone', attack: 'attack', exact: 'pitch', rhythm: 'timing', stability: 'steadiness', dynamics: 'loudness' }
const LEVEL_NAME: Record<number, string> = { 100: 'easy', 50: 'normal', 25: 'strict' }
const ASPECT_WORD: Record<ReviewAspect, string> = { pitch: 'pitch', key: 'key', tone: 'tone', attack: 'attack', timing: 'timing', steadiness: 'steadiness', loudness: 'loudness' }

/** After a test: the results, under the graph (or the lyrics) — no switching away from them. */
export function ResultsPanel() {
  const s = useStudio()
  const phone = usePhone()
  if (!s.lastResult) return null
  return (
    <div className="fade-in w-full">
      <ResultsBody phone={phone} />
    </div>
  )
}

/**
 * Above the graph on the results: you | original, voice effects, and ✕ back to
 * practice.
 */
export function ListenControls({ noSwitch }: { /** the you / song switch is shown elsewhere (phones: centred) */ noSwitch?: boolean }) {
  const s = useStudio()
  const phone = usePhone()
  return (
    <div className="fade-in flex items-center gap-1 sm:gap-1.5">
      {s.canReplay && !noSwitch && <VoiceSwitch />}
      {s.canReplay && s.replay && !phone && <VoiceTools />} {/* phones: beside the score */}
      {/* how it looks and leaving, apart from the listening controls */}
      {(s.canReplay && (!noSwitch || (s.replay && !phone))) && <span aria-hidden className="w-px h-5 bg-line mx-1" />}
      <StageToggle />
      <Tip tip="Back to practice">
        <button type="button" onClick={() => studio.leaveReview()} aria-label="back to practice"
          className="w-9 lg:w-auto lg:px-3 h-9 rounded-full text-sub flex items-center justify-center gap-1.5 text-[13px] font-medium hover:text-text hover:bg-sub-alt">
          <X size={18} /><span className="hidden lg:inline">Close results</span>
        </button>
      </Tip>
    </div>
  )
}

/** The voice tools: studio sound like the original's, tune, pitch, echo, reverb — for hearing your take back. */
function VoiceTools({ solid }: { /** beside Share, in the same clothes */ solid?: boolean }) {
  const s = useStudio()
  const [open, setOpen] = useState(false)
  const fx = s.voiceFx
  const on = fx.pitch !== 0 || fx.tune !== 0 || fx.echo !== 0 || fx.reverb !== 0 || fx.tone !== 0 || fx.volume !== 1 || fx.polish !== 0
  return (
    <>
      {open && s.replay && <Suspense fallback={null}><VoiceFxPanel onClose={() => setOpen(false)} /></Suspense>}
      <Tip tip="Voice tools: studio sound, tune, pitch, echo, reverb">
        <button type="button" onClick={() => { setOpen((o) => !o); studio.setListenSource('me') }} aria-label="voice effects" aria-pressed={open}
          className={cx('relative w-9 h-9 flex items-center justify-center rounded-full transition-colors', open || solid ? 'bg-sub-alt text-text' : 'text-sub hover:text-text hover:bg-sub-alt')}>
          <SlidersHorizontal size={17} />
          {on && !open && <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-main" />}
        </button>
      </Tip>
    </>
  )
}

/** Play your take or the original singer — switching never stops the music. */
export function VoiceSwitch() {
  const s = useStudio()
  const me = s.listenSource === 'me'
  const canOriginal = !!s.caps?.hasGuide
  return (
    <div className="relative flex items-center bg-sub-alt rounded-full p-[3px] text-[12.5px] font-medium">
      <span className="absolute top-[3px] bottom-[3px] w-[calc(50%-3px)] rounded-full bg-bg transition-transform duration-300 ease-[cubic-bezier(.3,.9,.3,1)]"
        style={{ transform: me ? 'translateX(0)' : 'translateX(100%)' }} />
      <Tip tip="Play your voice with the music (V)">
        <button type="button" onClick={() => studio.setListenSource('me')}
          className={cx('relative z-10 flex items-center gap-1.5 h-8 short:h-7 rounded-full w-[4.75rem] sm:w-[5.5rem] justify-center transition-colors duration-300', me ? 'text-text' : 'text-sub hover:text-text')}>
          <MicVocal size={13} /> Cover
        </button>
      </Tip>
      <Tip tip={canOriginal ? 'Play the original song (V)' : 'The original song can’t play here.'}>
        <button type="button" onClick={() => studio.setListenSource('original')} disabled={!canOriginal}
          className={cx('relative z-10 flex items-center gap-1.5 h-8 short:h-7 rounded-full w-[4.75rem] sm:w-[5.5rem] justify-center transition-colors duration-300 disabled:opacity-30', !me ? 'text-text' : 'text-sub hover:text-text')}>
          <Music2 size={13} /> Song
        </button>
      </Tip>
    </div>
  )
}

/** A score in words: what a teacher would say first. */
function verdict(score: number | null): string {
  if (score === null) return 'Not enough singing to score'
  if (score >= 0.9) return 'Superb!'
  if (score >= 0.75) return 'Great singing!'
  if (score >= 0.6) return 'Really good!'
  if (score >= 0.45) return 'Good going!'
  if (score >= 0.25) return 'Nice start'
  return 'Keep going'
}

/** The best part of a take and the one to work on next, in a line. */
function advice(r: Evaluation, keys: MetricKey[], own: boolean): string {
  const scored = keys.flatMap((k) => (r.metrics[k].score === null ? [] : [{ k, v: r.metrics[k].score! }])).sort((a, b) => b.v - a.v)
  if (scored.length < 2) return own ? 'Sing a little more of the song next time.' : ''
  const best = scored[0]
  const worst = scored[scored.length - 1]
  if (!own) return `Best part: ${SHORT[best.k]}, ${pct(best.v)}`
  if (r.harmony.keyClash) return 'You sang in another key than the music. Try starting on the singer’s first note.'
  if (worst.v >= 0.85) return 'Every part of it was strong.'
  return `Best part: ${SHORT[best.k]}. Work on ${SHORT[worst.k]} next.`
}

/** The score and what it means, each part of it (press one to see it on the graph), what to do with it, and a line of detail. */
function ResultsBody({ phone }: { phone: boolean }) {
  const s = useStudio()
  const r = s.lastResult!
  const notes = s.track?.notes ?? []
  const keys = ORDER.filter((k) => k !== 'exact' || s.settings.scoringMode === 'exact')
  const aspects = availableAspects(r, notes)
  const aspect = aspects.includes(s.reviewAspect) ? s.reviewAspect : 'pitch'
  const weights = Object.keys(r.overall.weights).map((k) => SHORT[k as MetricKey])
  const phrase = s.loop ? s.attempts[s.attempts.length - 1]?.phrase ?? null : null
  const history = s.attempts.filter((a) => a.phrase === phrase).slice(-12)
  const own = !s.viewing || !!s.viewing.mine
  const share = r.overall.score !== null && !s.viewing
  const tools = phone && s.canReplay && !!s.replay
  const words = advice(r, keys, own)
  return (
    <div className="w-full flex flex-col gap-2.5 sm:gap-3 short:gap-1.5">
      {topRowShown(s) ? <TopRow /> : own && !s.viewing && r.overall.score !== null && <SaveScores />}
      <div className="flex flex-wrap lg:flex-nowrap items-center gap-x-3 lg:gap-x-8 gap-y-2.5 short:gap-y-1">
        <div className="flex-1 lg:flex-none min-w-0 flex items-center gap-3 sm:gap-4">
          {s.settings.showOverall && r.overall.score !== null && (
            <Tip wide tip={weights.length ? <>The average of your {weights.length} scores ({weights.join(', ')}).</> : 'Not enough singing for an overall score.'}>
              <div aria-label="overall score" className="cursor-default accent-text font-semibold tabular-nums leading-none tracking-[-0.03em] text-[30px] sm:text-[44px] short:text-[26px]">{pct2(r.overall.score)}</div>
            </Tip>
          )}
          <div className={cx('min-w-0 leading-snug', r.overall.score !== null && 'lg:w-[13.5rem]')}>
            <div className="text-[15px] sm:text-[17px] short:text-[14px] font-semibold tracking-tight text-text truncate">
              {own ? verdict(r.overall.score) : `${s.viewing!.name}’s take`}
            </div>
            {words && !phone && <div className="mt-0.5 text-[12.5px] text-sub short:truncate">{words}</div>}
          </div>
        </div>
        {(share || tools || (phone && s.challenge !== null)) && (
          <div className="lg:order-3 shrink-0 flex items-center gap-2">
            {phone && <ChallengeBadge />}
            {tools && <VoiceTools solid />}
            {share && <ShareButton compact={phone} />}
          </div>
        )}
        {words && phone && <p className="basis-full -mt-1 text-[12.5px] leading-snug text-sub">{words}</p>}
        {/* phones: swipe for the rest of them */}
        {r.overall.score !== null && <div role="group" aria-label="scores" className="edge-fade basis-full lg:basis-0 lg:flex-1 min-w-0 flex items-stretch gap-1 sm:gap-1.5 overflow-x-auto overscroll-x-contain">
          {keys.map((k) => (
            <MetricTile key={k} k={k} m={r.metrics[k]} selected={ASPECT_OF[k] === aspect && (k !== 'exact' || !keys.includes('shape'))} selectable={aspects.includes(ASPECT_OF[k])} />
          ))}
          {s.settings.showHistory && history.length > 1 && !phone && (
            <Tip tip="Your recent tries. The bright bar is this one." className="hidden xl:flex self-center">
              <div className="flex items-end gap-[3px] h-9 ml-3">
                {history.map((a, i) => (
                  <div key={a.id} className={cx('w-1.5 rounded-sm', i === history.length - 1 ? 'bg-main' : 'bg-sub/60')}
                    style={{ height: `${Math.max(10, ((a.scores.overall ?? a.scores.shape) ?? 0) * 100)}%` }} />
                ))}
              </div>
            </Tip>
          )}
        </div>}
      </div>
      {(r.overall.score !== null || s.viewing) && <DetailLine aspect={aspect} />}
    </div>
  )
}

/** "Can you beat me?": a picture of the score and a link to the same song, to send to friends. */
function ShareButton({ compact }: { compact?: boolean }) {
  const s = useStudio()
  const [busy, setBusy] = useState(false)
  const share = async () => {
    const m = s.lastResult?.metrics
    const info = studio.shareInfo([['pitch', m?.shape.score ?? null], ['in key', m?.harmony.score ?? null], ['rhythm', m?.rhythm.score ?? null]])
    if (!info) return
    setBusy(true)
    try {
      const { challengeLink, drawCard, shareText } = await loadShareCard()
      const link = challengeLink(info.songId, info.score)
      const text = `${shareText(info)} ${link}`
      const file = new File([await drawCard(info)], 'lemody-score.png', { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text })
        } catch (e) {
          if ((e as Error).name !== 'AbortError') throw e // closed the share sheet: fine
        }
        return
      }
      // computers without a share sheet: save the picture, copy the link
      const a = document.createElement('a')
      a.href = URL.createObjectURL(file)
      a.download = file.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
      await navigator.clipboard?.writeText(text).catch(() => {})
      studio.toast('Picture saved, link copied', 2600)
    } catch {
      studio.toast('That couldn’t be shared. Please try again.', 3000)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Tip tip="Send your score to friends: can they beat it?">
      <button type="button" onClick={() => void share()} disabled={busy} aria-label="share your score"
        className={cx('shrink-0 flex items-center gap-1.5 rounded-full bg-sub-alt text-text hover:text-main font-medium disabled:opacity-60',
          compact ? 'w-9 h-9 justify-center' : 'text-[13px] px-4 h-9')}>
        {busy ? <Loader2 size={15} className="animate-spin" /> : <Share2 size={15} />}
        {!compact && 'Share'}
      </button>
    </Tip>
  )
}

/** One part of the score: its name, how much, and a bar to compare them at a glance. */
function MetricTile({ k, m, selected, selectable }: { k: MetricKey; m: MetricResult; selected: boolean; selectable: boolean }) {
  const lines = m.score === null ? [`Couldn't measure this time: ${m.note}.`] : plainDetails(k, m)
  return (
    <Tip wide className="shrink-0 sm:shrink sm:flex-1 min-w-0" tip={<>{ABOUT[k]}{lines.map((l) => <span key={l} className="block mt-1 opacity-80">{l}</span>)}{selectable && <span className="block mt-1 opacity-60">Click to see where on the graph.</span>}</>}>
      <button type="button" disabled={!selectable} onClick={() => studio.setReviewAspect(ASPECT_OF[k])} aria-pressed={selected}
        className={cx('w-[4.6rem] sm:w-full min-w-0 rounded-xl px-2 sm:px-2.5 py-2 short:py-1 text-left transition-colors',
          selected ? 'bg-sub-alt' : selectable ? 'hover:bg-sub-alt/50' : 'cursor-default')}>
        <span className={cx('block text-[16px] sm:text-[19px] short:text-[15px] font-medium tabular-nums leading-none', m.score === null ? 'text-sub' : 'text-text')}>{pct(m.score)}</span>
        <span className={cx('block mt-1.5 text-[11.5px] sm:text-[12px] leading-none whitespace-nowrap first-letter:uppercase', selected ? 'text-text' : 'text-sub')}>{SHORT[k]}</span>
        <span className="block mt-2 short:mt-1 h-[3px] rounded-full bg-line overflow-hidden">
          <span className={cx('block h-full rounded-full', selected ? 'bg-grad' : 'bg-main/55')} style={{ width: `${Math.round((m.score ?? 0) * 100)}%` }} />
        </span>
      </button>
    </Tip>
  )
}

/** One line: what was sung, any chord clashes, and the worst moments for the selected aspect. */
function DetailLine({ aspect }: { aspect: ReviewAspect }) {
  const s = useStudio()
  const r = s.lastResult!
  const notes = s.track?.notes ?? []
  const list = reviewNotes(r, notes, aspect, s.settings.toleranceCents, s.settings.scoringMode === 'exact')
  const bad = list.filter((n) => n.severity !== null && n.severity > 0.02).sort((a, b) => b.severity! - a.severity!)
  // your own take on today's top (just sung, or opened from the board): yours to download
  const coverId = s.viewing ? (s.viewing.mine && s.viewing.hasVoice ? s.viewing.id : null)
    : s.topRank?.id && !s.topRank.guest && !s.topRank.saving ? s.topRank.id : null
  const word = (i: number) => {
    const n = notes[i]
    if (n?.lyric?.trim()) return n.lyric.trim()
    for (const l of s.lyricsShown) for (const w of l.words ?? []) if (w.end > n.startTime && w.start < n.endTime) return w.text.trim()
    return null
  }
  return (
    <div className="edge-fade flex flex-nowrap items-center gap-x-3 text-[12px] sm:text-[12.5px] text-sub min-h-6 whitespace-nowrap overflow-x-auto [&>*]:shrink-0">
      {s.viewing && (
        <Tip tip={s.viewing.mine && s.viewing.voicePrivate ? 'Your take on today’s top. Your voice is private: only you can listen. ▶ plays it with the music.'
          : s.viewing.hasVoice ? 'A take from today’s top. ▶ plays their voice with the music.' : 'A take from today’s top. They kept their voice private: ▶ plays the original singer, with their pitch line.'}>
          <button type="button" onClick={() => navigate('/top')} className="flex items-center gap-1.5 pl-0.5 pr-2 py-0.5 rounded-full bg-sub-alt text-text">
            {s.viewing.photo
              ? <SingerPhoto name={s.viewing.name} username={s.viewing.username}><img src={s.viewing.photo} alt="" referrerPolicy="no-referrer" className="w-4 h-4 rounded-full" /></SingerPhoto>
              : <Crown size={12} className="ml-1" />}
            <SingerName name={s.viewing.name} username={s.viewing.username} />{s.viewing.rank ? ` · #${s.viewing.rank} today${s.resultMode ? ` on ${levelName(s.resultMode.toleranceCents)}` : ''}` : ''}{s.viewing.mine && s.viewing.voicePrivate ? ' · private, only you can listen' : s.viewing.hasVoice ? '' : ' · voice private'}
          </button>
        </Tip>
      )}
      {s.viewing?.changed && (
        <Tip tip={s.viewing.changed.reason
          ? `Lemody changed this score (it was ${(s.viewing.changed.original * 100).toFixed(2)}%). Why: ${s.viewing.changed.reason}`
          : `Lemody checked this take and changed its score (it was ${(s.viewing.changed.original * 100).toFixed(2)}%).`}>
          <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-sub-alt text-text">
            score changed by Lemody{s.viewing.changed.reason ? `: ${s.viewing.changed.reason.length > 60 ? s.viewing.changed.reason.slice(0, 57) + '…' : s.viewing.changed.reason}` : ''}
          </span>
        </Tip>
      )}
      {s.topRank && !topRowShown(s) && (
        <Tip tip={s.topRank.saving ? 'Saving your take to today’s top…' : s.topRank.guest ? 'Your take is on today’s top as a guest singer — sign in to show your name next time.' : s.topRank.saving ? 'Saving your take to today’s top…' : s.topRank.voice === 'shared' ? 'Your take is on today’s top — others can open it and hear you.' : 'Your take is on today’s top — others can see your result and pitch line. Your voice is private: only you can listen.'}>
          <button type="button" onClick={() => showOnTop(s.topRank?.id ?? null)} className={cx('flex items-center gap-1 px-2 py-0.5 rounded-full bg-sub-alt text-text', s.topRank.saving && 'opacity-60')}>
            <Crown size={12} /> #{s.topRank.rank} on today’s {levelName(s.topRank.level)} board{s.topRank.saving ? '…' : ''}
          </button>
        </Tip>
      )}
      {coverId && (
        <Tip tip="Download your cover: the whole song, with your voice where you sang (the original singer before and after).">
          <button type="button" onClick={() => void studio.downloadCover(coverId)} disabled={s.coverMaking}
            className="flex items-center gap-1 px-2 py-0.5 rounded-full surface text-text disabled:opacity-60">
            {s.coverMaking ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
            {s.coverMaking ? 'Making your cover…' : 'Download my cover'}
          </button>
        </Tip>
      )}
      {s.resultMode && (
        <Tip tip={`Scored on ${LEVEL_NAME[s.resultMode.toleranceCents] ?? 'custom'} difficulty, ${s.resultMode.scoringMode === 'exact' ? 'checking the original notes' : 'melody shape (any key)'}.`}>
          <span className="px-2 py-0.5 rounded-full bg-sub-alt text-text cursor-default">
            <span className="capitalize">{LEVEL_NAME[s.resultMode.toleranceCents] ?? 'custom'}</span>{s.resultMode.scoringMode === 'exact' && ', exact notes'}
          </span>
        </Tip>
      )}
      <span>{r.notesSung} of {r.notesTotal} notes sung</span>
      {r.keyOffset !== null && <span>· {keyText(r.keyOffset)}</span>}
      {(r.harmony.keyClash || r.harmony.clashes > 0) && (
        <Tip wide tip={
          r.harmony.keyClash
            ? 'You sang in a different key from the music, so your notes don’t fit its chords and sound out of tune against it — even when your melody shape is right. Sing it where the original does, or an octave lower or higher.'
            : 'Some notes didn’t fit the chord the music was playing at that moment, so they sound off against the backing. Often it means you drifted slightly out of the song’s key.'
        }>
          <span className="cursor-help">· <span className="text-error">{r.harmony.keyClash ? 'your key clashes with the music' : `${r.harmony.clashes} ${r.harmony.clashes === 1 ? 'note' : 'notes'} clashed with the chords`}</span>
          </span>
        </Tip>
      )}
      {r.voiceOctave !== 0 && (
        <Tip wide tip={`You sang ${Math.abs(r.voiceOctave) === 12 ? 'an octave' : 'two octaves'} ${r.voiceOctave < 0 ? 'lower' : 'higher'} than the original singer — your voice's natural range (a man singing a woman's song, or the other way round). That's not a mistake: everything is scored in your own octave.`}>
          <span className="cursor-help">· scored in your octave</span>
        </Tip>
      )}
      <span className="text-sub/40">|</span>
      {bad.length === 0 ? (
        <span>{ASPECT_WORD[aspect]}: nothing to fix</span>
      ) : (
        <>
          <span><span className="text-error">{bad.length}</span> off in {ASPECT_WORD[aspect]}:</span>
          {bad.slice(0, 3).map((n) => {
            const note = notes[n.noteIndex]
            const w = word(n.noteIndex)
            return (
              <Tip key={n.noteIndex} tip="Jump the graph to this spot">
                <button type="button" onClick={() => studio.seek(Math.max(0, note.startTime - 1))}
                  className="text-text hover:text-main underline underline-offset-4 decoration-2"
                  style={{ textDecorationColor: `color-mix(in srgb, var(--error) ${Math.round(35 + 65 * n.severity!)}%, transparent)` }}>
                  {w ? `“${w}” ` : ''}{formatTime(note.startTime)} {n.label}
                </button>
              </Tip>
            )
          })}
        </>
      )}
    </div>
  )
}

/** Your key against the original's, the way it sounds with the music: octaves don't count. */
function keyText(k: number): ReactNode {
  const r = Math.round(k)
  const oct = Math.round(r / 12)
  const away = r - 12 * oct // −6 … +6
  const octave = oct === 0 ? '' : ` (${Math.abs(oct) === 1 ? 'an octave' : `${Math.abs(oct)} octaves`} ${oct > 0 ? 'up' : 'down'})`
  if (Math.abs(k - 12 * oct) < 0.5) return oct === 0 ? 'original key' : `original key${octave}`
  return `${Math.abs(away)} ${Math.abs(away) === 1 ? 'key' : 'keys'} ${away > 0 ? 'higher' : 'lower'}${octave}`
}

/** Details in plain language (no cents, no dB jargon). */
function plainDetails(k: MetricKey, m: MetricResult): string[] {
  const d = m.details
  const n = (x: unknown) => (typeof x === 'number' ? x : null)
  switch (k) {
    case 'shape':
      return [`Right direction: ${pct(n(d.direction))} · right size of jumps: ${pct(n(d.intervals))}`]
    case 'rhythm': {
      const on = n(d.medianOnsetMs)
      return [on === null ? '' : Math.abs(on) <= 30 ? 'You came in right on time.' : `You usually came in ${Math.abs(on) < 150 ? 'a little' : 'quite'} ${on > 0 ? 'late' : 'early'}.`].filter(Boolean)
    }
    case 'stability':
      return [n(d.unstable) || n(d.wobble) ? `${d.unstable} long notes wavered.` : 'No wavering — nice.']
    case 'dynamics':
      return [n(d.yourRangeDb) !== null && n(d.refRangeDb) !== null && n(d.yourRangeDb)! < n(d.refRangeDb)! * 0.5 ? 'Try more contrast between soft and strong.' : 'Good contrast between soft and strong.']
    case 'exact':
      return [`Hit ${d.hit} of ${d.notes} notes, on average ${centsInWords(n(d.avgOffCents))}.`]
    case 'harmony': {
      const k = n(d.keyOffset) ?? 0
      const away = Math.abs(k - 12 * Math.round(k / 12))
      const lines = [away < 0.3 ? 'Your key matches the music.' : `Your key is ${Math.round(away) || 'a fraction of'} ${Math.round(away) === 1 ? 'key' : 'keys'} away from the music — sing it where the original does, or an octave lower or higher.`]
      if (n(d.clashes)) lines.push(`${d.clashes} of ${d.checked} notes didn\u2019t fit the chords.`)
      return lines
    }
    case 'tone': {
      const noisy = n(d.noisy) ?? 0
      return [noisy < 0.1 ? 'Clean, clear sound.' : noisy < 0.3 ? 'A little breathy in places.' : 'Quite breathy or rough — try more support from your breath.']
    }
    case 'attack': {
      const ms = n(d.medianSettleMs)
      const lines = [ms === null ? '' : ms <= 70 ? 'You landed straight on the notes.' : `It took about ${ms} ms to settle on a note.`]
      if (n(d.scoops)) lines.push(`You scooped up into ${d.scoops} notes.`)
      return lines.filter(Boolean)
    }
  }
}

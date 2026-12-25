import { applyTint } from '../lib/tint'
import type { Backdrop } from '../lib/backdropLight'
// The studio controller: owns the playback engine, microphone, takes and
// scoring, and drives the per-frame render loop. React subscribes to a small
// snapshot that only changes on user-visible state changes (not per frame).

import { analyzer, ApiError } from '../api/analyzer'
import { showMissing } from './missingSong'
import { withScoreChange } from '../lib/scoreChange'
import { signedIn, signInWithGoogle } from '../auth/firebase'
import { levelTake } from '../lib/level'
import { demoSource, demoTrack } from '../audio/demo'
import { analyzerSource, embedSource, fileSource, PlaybackEngine, type AudioSource } from '../audio/engine'
import { streamStem } from '../audio/stream'

/** A song opens once this share of it has arrived (at least OPEN_MIN_SEC); the rest streams in. */
const OPEN_SHARE = 0.07
const OPEN_MIN_SEC = 6
import { isBluetoothMic, MicError, MicInput, type MicReading } from '../audio/mic'
import { midiToNoteName } from '../lib/music'
import { EmbedAudio, EmbedPair, nearestRate } from '../audio/embed'
import { tidyTitle } from '../lib/titles'
import { parseLrc } from '../lib/parsers/lrc'
import { parseMidi } from '../lib/parsers/midi'
import { applyChart, parseUltraStar } from '../lib/parsers/ultrastar'
import { buildPhrases, lyricLineAt, phraseAt, phraseForNav, PHRASE_LEAD_IN, plainTextToLines, suggestBreaths } from '../lib/phrases'
import { lineEnd, lyricGate, retextLine, withWordTiming } from '../lib/lyricTiming'
import { alignToVoice, FINE_VOICE, voicedSpans } from '../lib/voiceAlign'
import { CoachState, voiceIssue, type VoiceIssue } from '../lib/voiceCoach'
import { reviewNotes, type NoteReview, type ReviewAspect } from '../lib/review'
import { chordAt, clashesWith, DEFAULT_EVAL, evaluate, liveGuidance, type EvalSettings, type Evaluation, type LiveGuidance } from '../lib/evaluation'
import { formatTime, median } from '../lib/music'
import { steadyDelay } from '../lib/delay'
import { noteAt, type LiveState } from '../lib/scoring'
import { phraseLoop, type LoopRegion } from '../lib/timeline'
import type { Attempt, BreathMark, LyricLine, NoteResult, Phrase, ReferenceNote, ReferenceTrack, UserFrame } from '../lib/types'
import type { GraphRenderer, GraphView } from '../render/graph'
import { events } from './events'
import { NO_FX, shiftCurve, STEP, type VoiceFx } from '../lib/voiceFx'
import { studioSound } from '../lib/studioSound'
import { beatAt, trackBeats } from '../lib/beats'
import type { FxIn, FxOut } from '../audio/voiceFx.worker'
import { persist, type Settings, type SongPrefs } from './persist'
import type { ShareInfo } from '../lib/shareCard'
import { levelOf } from '../components/levels'
import { packFrames, placeOn, sungShare, TOP_MIN_SCORE, TOP_MIN_SECONDS, TOP_SUNG_SHARE, unpackFrames, wavOf } from '../lib/topTake'

export type MicState = 'off' | 'starting' | 'on' | 'error'

export interface Snapshot {
  track: ReferenceTrack | null
  caps: { canSpeed: boolean; canTranspose: boolean; hasGuide: boolean; /** the sound comes from the song's own video */ embed: boolean } | null
  busy: string | null
  /** 0..1 while audio downloads / converts / decodes (null: no measurable progress) */
  busyProgress: number | null
  /** what's happening right now under the busy label, e.g. "downloading · 3.1 / 5.9 MB" */
  busyDetail: string | null
  playing: boolean
  /** Playing, but waiting for more of the song to arrive (a spinner on the play button). */
  buffering: boolean
  /** Song seconds downloaded so far (the grey part of the progress bar). */
  loadedTime: number
  speed: number
  transpose: number
  loop: LoopRegion | null
  metronome: boolean
  phrases: Phrase[]
  phrase: number
  breaths: BreathMark[]
  lyrics: LyricLine[]
  lyricPos: { line: number; word: number }
  mic: MicState
  micError: string | null
  muted: boolean
  /** during a test: what's stopping the mic from hearing the singer well (shown as a note) */
  voiceIssue: VoiceIssue | null
  settings: Settings
  attempts: Attempt[]
  lastResult: Evaluation | null
  /** While singing: a steady delay found between your voice and the music (ms, + = you're behind), offered as a one-tap fix. */
  delayHint: { ms: number } | null
  /** A delay just fixed while singing (ms moved), for a few seconds: shown with an undo. */
  delayDone: { ms: number; auto: boolean; id: number } | null
  /** The delay between your voice and the music, fixed by itself after the last test (ms, + = you were late), and the headphone delay setting before it (to undo). */
  autoSync: { ms: number; before: number | null } | null
  offsetMs: number
  error: string | null
  /** A recorded take is available to listen back to. */
  canReplay: boolean
  /** Listening back to your take (mic off, focused layout). */
  replay: boolean
  /** Which vocal is audible while listening back. Switching never pauses the song. */
  listenSource: 'me' | 'original'
  /** Effects on your voice when listening back (results screen). */
  voiceFx: VoiceFx
  /** A new pitch / tune for your voice is being rendered */
  voiceFxBusy: boolean
  /**
   * A test is running: started by singing (playing with the mic on), kept
   * through pauses, ended with "end" / Esc / mic off / song end. Options are
   * locked while it runs; results appear when it ends.
   */
  session: boolean
  /** Background lyric work in progress, e.g. "finding lyrics" / "timing words". */
  /** the lyrics as displayed: in the script chosen in settings (the stored ones stay as found) */
  lyricsShown: LyricLine[]
  lyricsStatus: string | null
  /** Why word timing is only estimated (e.g. alignment model unavailable). */
  lyricsNote: string | null
  toast: { id: number; text: string } | null
  /** What the results screen is highlighting on the graph. */
  reviewAspect: ReviewAspect
  /** After a test: show the results or the lyrics in the bottom panel. */
  resultsView: 'results' | 'lyrics'
  /** Results mode: the sung section that playback, seeking and the graph focus on. */
  focus: { start: number; end: number } | null
  /** The difficulty and scoring mode the shown result was scored with. */
  resultMode: { toleranceCents: number; scoringMode: 'shape' | 'exact' } | null
  /**
   * Your result made today's top: its place (saving: being sent) and whether everyone
   * can hear your voice — you're asked first ('ask').
   */
  /** guest: the take would make it, but a guest's can't be listed until they sign in */
  /** guest: on it as "a guest singer"; seen: the guest closed the note about it */
  /** a friend's link: the score to beat on this song (0–100), until another song opens */
  challenge: number | null
  topRank: { rank: number; /** the difficulty it was sung at: each has its own board */ level: number; id: string | null; saving: boolean; voice: 'ask' | 'sending' | 'shared' | 'private' | 'no'; guest?: boolean; seen?: boolean } | null
  /** The result shown is someone's take from today's top, not yours. */
  viewing: { id: string; name: string; username?: string | null; photo: string | null; rank: number | null; hasVoice: boolean; mine?: boolean; voicePrivate?: boolean
    /** Lemody changed this take's score (the reason only for its singer / the admin) */
    changed?: { original: number; reason?: string } | null; admin?: boolean } | null
  /** Your cover is being made for download. */
  coverMaking: boolean
  /** The results are up while the music to hear your take with still loads; ▶ pressed meanwhile starts it when it's there. */
  preparing: boolean
  playSoon: boolean
  /** Asking, before the first take goes on today's top, for the age box and consent. */
  topConsentAsk: boolean
}

/** The last take's voice, in memory (uploaded only when it makes today's top, and only if you share). */
interface RecordedTake {
  samples: Float32Array
  sampleRate: number
  /** Song time of the first sample (latency-compensated, like the pitch frames). */
  start: number
  speed: number
  transpose: number
  from: number
  /** Song time of the last sung moment. */
  to: number
  frames: UserFrame[]
}

export interface LiveInfo {
  time: number
  duration: number
  level: number
  state: LiveState
  cents: number | null
  midi: number | null
  target: number | null
  label: string
  lastPass: number | null
  guidance: LiveGuidance
  /** Singer's key relative to the reference (semitones), estimated from recent notes. */
  keyOffset: number | null
  /** Sung note clashes with the accompaniment chord (only when harmony is reliable). */
  clash: boolean
  exact: boolean
}

type Listener = () => void

/** A steady delay at least this big (ms) between your voice and the music is fixed by itself after a test. */
const AUTO_SYNC_MS = 60
// While singing: a big delay, the same in three checks 2.5 s apart (lib/delay.ts), after at least
// 14 s of singing, is offered as a one-tap fix. Smaller ones wait for the end of the test.
/** The offer stands this long (s) before it is taken up by itself, with an undo. */
const DELAY_AUTO_AFTER = 18
/** Phones: live scoring is lighter (a shorter stretch, less often) so the graph stays smooth. */
const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

export class Studio {
  private engine: PlaybackEngine | null = null
  /** The open song's own video, which gives the sound (and the picture behind the graph); null: the sound is Lemody's own copy. */
  embed: EmbedAudio | null = null
  /** Songs whose video wouldn't play here: they play from Lemody's own copy instead. */
  private embedBlocked = new Set<string>()
  /** the results are playing a karaoke video (see useKaraoke); songs whose karaoke video would not play */
  private karaokeOn = false
  /** results with a karaoke video: the song's own video, kept playing beside it for the song / cover switch */
  private songEmbed: EmbedAudio | null = null
  private pair: EmbedPair | null = null

  /** The videos on screen, in a fixed order (the song's own first), and the one in front. */
  get pictures(): { all: EmbedAudio[]; front: EmbedAudio } | null {
    if (!this.embed) return null
    if (!this.pair || !this.songEmbed) return { all: [this.embed], front: this.embed }
    const front = this.snap.listenSource === 'original' && !this.songEmbed.failed ? this.songEmbed : this.embed
    return { all: [this.songEmbed, this.embed], front }
  }
  private karaokeBlocked = new Set<string>()
  private mic = new MicInput()
  private listeners = new Set<Listener>()
  private liveListeners = new Set<(l: LiveInfo) => void>()
  private renderer: GraphRenderer | null = null
  private raf = 0
  private timer: ReturnType<typeof setInterval> | undefined
  private heartbeat: ReturnType<typeof setInterval> | undefined
  private baseTrack: ReferenceTrack | null = null
  private prefs: SongPrefs = {}

  // high-frequency state (never in the React snapshot)
  private frames: UserFrame[] = []
  private ghost: UserFrame[] = []
  private results = new Map<number, NoteResult>()
  private takeFrom: number | null = null
  /** Where the current stretch of singing began (after a seek in a test, the seek point). */
  private segFrom: number | null = null
  /** A test is under way and has a take to splice into (seeking back re-sings from there). */
  private sessionTake = false
  private nextScore = 0
  private live: LiveInfo = {
    time: 0, duration: 0, level: 0, state: 'idle', cents: null, midi: null, target: null, label: '', lastPass: null,
    guidance: { pitch: null, cents: null, dynamics: null }, keyOffset: null, clash: false, exact: false,
  }
  // Relative loudness tracking (dB). Only ever compared to the singer's own median.
  private voicedLevels: number[] = []
  private unvoicedLevels: number[] = []
  private levelBase: number | null = null
  private levelFloor = -90
  private levelEma: number | null = null
  private refLoudMedian = 0
  private clashFrames = 0
  private lastLiveEval = 0
  private lagSeen: number[] = []
  private lastLagAt = 0
  private lastLag = 0
  private hintSince = 0
  /** What was moved by fixing the delay while singing (to undo, and shown with the results). */
  private liveFix: { ms: number; before: number | null } | null = null
  // Recording of the current take (raw mic samples) and the last finished one.
  private recChunks: Float32Array[] = []
  private recStart: number | null = null
  private recLen = 0
  /** Best evaluation of the running test (shown when it ends). */
  private sessionEval: Evaluation | null = null
  /** Analyzer song id of the loaded song (null for the demo / local files). */
  private analyzerId: string | null = null
  private lyricsJob = 0
  private reviewCache: { key: unknown[]; map: Map<number, NoteReview> } | null = null
  private lastTake: RecordedTake | null = null
  private static MAX_REC_SEC = 600
  private lastLiveEmit = 0
  private lastLevelStats = 0
  private lastView: GraphView | null = null
  /** The take's frames / results grow in place, so their sizes are tracked separately. */
  private lastSizes = ''
  /** Set whenever app state changes, so the next frame redraws. */
  private viewDirty = true

  constructor() {
    this.mic.onReading = (r) => this.onMicReading(r)
    this.mic.onChunk = (samples, endFrame) => this.onMicChunk(samples, endFrame)
  }

  snap: Snapshot = {
    track: null, caps: null, busy: null, busyProgress: null, busyDetail: null, playing: false, buffering: false, loadedTime: 0, speed: 1, transpose: 0, loop: null, metronome: false,
    phrases: [], phrase: -1, breaths: [], lyrics: [], lyricPos: { line: -1, word: -1 }, mic: 'off', micError: null,
    muted: false, voiceIssue: null, delayHint: null, delayDone: null, settings: persist.settings(), attempts: [], lastResult: null, autoSync: null, challenge: null, offsetMs: 0, error: null,
    canReplay: false, replay: false, listenSource: 'me', voiceFx: NO_FX, voiceFxBusy: false, session: false, lyricsShown: [], lyricsStatus: null, lyricsNote: null, toast: null, reviewAspect: 'pitch', resultsView: 'results', focus: null, resultMode: null,
    topRank: null, viewing: null, coverMaking: false, preparing: false, playSoon: false, topConsentAsk: false,
  }

  // ---- subscription ---------------------------------------------------------

  subscribe = (fn: Listener) => {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }
  getSnapshot = () => this.snap
  onLive(fn: (l: LiveInfo) => void) {
    this.liveListeners.add(fn)
    fn(this.live)
    return () => void this.liveListeners.delete(fn)
  }
  private set(patch: Partial<Snapshot>) {
    if (patch.busy !== undefined) {
      // a new (or no) busy task starts with no progress
      patch = { busyProgress: null, busyDetail: null, ...patch }
      this.stemFrac = { backing: 0, vocals: 0 }
      this.stemDetail = { backing: '', vocals: '' }
    }
    this.snap = { ...this.snap, ...patch }
    this.viewDirty = true
    this.listeners.forEach((l) => l())
  }

  attachRenderer(r: GraphRenderer | null) {
    this.renderer = r
    if (r) this.startLoop()
  }

  // ---- engine ---------------------------------------------------------------

  private ensureEngine(): PlaybackEngine {
    if (!this.engine) {
      const e = new PlaybackEngine()
      e.onDiscontinuity = () => this.endTake()
      e.onSilenced = () => this.toast('No sound? Tap anywhere to bring it back', 4000)
      e.onEnded = () => {
        this.set({ playing: false })
        this.endSession()
      }
      e.subscribe(() => {
        const loadedTime = Math.round(e.loadedTime * 4) / 4
        if (this.snap.playing !== e.playing || this.snap.buffering !== e.buffering || this.snap.loadedTime !== loadedTime) {
          this.set({ playing: e.playing, buffering: e.buffering, loadedTime })
        }
      })
      e.onFailed = (m) => this.toast(m)
      this.engine = e
      this.applyVolumes()
    }
    return this.engine
  }

  /**
   * Headphone delay: how far behind the scheduled audio you actually hear it.
   * The graph (playhead + melody) is drawn this much later, and your voice is
   * aligned with the same value, so lines match what you hear.
   */
  setHeadphoneDelay(ms: number | null) {
    this.updateSettings({ latencyMs: ms === null ? null : Math.max(0, Math.min(500, Math.round(ms))) })
    this.renderOnce()
  }

  /**
   * After a test: apply the measured lag between your line and the melody as
   * extra headphone delay, and re-align the take you just sang so the results
   * reflect it straight away.
   */
  applySyncFix(lagMs: number, quiet = false): Evaluation | null {
    const before = this.latencySec * 1000
    this.setHeadphoneDelay(before + lagMs)
    const dt = (this.latencySec * 1000 - before) / 1000
    const take = this.lastTake
    const track = this.snap.track
    if (!take || !track || !dt) return null
    for (const f of take.frames) f.t -= dt
    take.start -= dt
    take.from -= dt
    take.to -= dt
    const ev = evaluate(track.notes, take.frames, take.from, take.to, this.evalSettings(), track.harmony, track.contour)
    if (this.engine?.playing) this.engine.pause()
    const e = this.engine
    if (e && this.snap.replay) {
      const buf = e.ctx.createBuffer(1, take.samples.length, take.sampleRate)
      buf.copyToChannel(this.playable(take) as Float32Array<ArrayBuffer>, 0)
      e.setVoice({ buffer: buf, start: take.start })
    }
    this.reviewCache = null
    this.set({ lastResult: ev })
    this.renderVoiceFx() // the tune follows the corrected timing
    if (!quiet) this.toast(`Voice delay: ${Math.round(this.latencySec * 1000)} ms`)
    return ev
  }

  /** Put back the delay fix made by itself after the last test (and the take's timing with it). */
  undoAutoSync() {
    const a = this.snap.autoSync
    if (!a) return
    this.applySyncFix(-a.ms, true)
    this.updateSettings({ latencyMs: a.before }) // back to exactly what it was (auto, or your own number)
    this.set({ autoSync: null })
  }

  get latencySec(): number {
    const s = this.snap.settings
    if (s.latencyMs !== null) return s.latencyMs / 1000
    return (this.engine?.outputLatency ?? 0.02) + 0.015 + (this.embedding ? 0.1 : 0) // a video's sound arrives a little after its clock
  }

  /** A picture is playing behind the graph (set by the video backdrop): the graph then draws only its lines. */
  videoActive = false
  /** How bright the picture behind the graph is, place by place: the lines shade to it (lib/backdropLight). */
  backdrop: Backdrop | null = null
  setBackdrop(b: Backdrop | null) {
    if (this.backdrop === b) return
    this.backdrop = b
    this.viewDirty = true
  }
  setVideoOn(on: boolean) {
    if (this.videoActive === on) return
    this.videoActive = on
    this.viewDirty = true
  }

  /** The song time the singer is hearing now (playhead). */
  heardTime(): number {
    const e = this.engine
    if (!e) return 0
    e.heardLag = this.latencySec
    return e.heardTime()
  }

  get audioContext() {
    return this.ensureEngine().ctx
  }

  playClick(when: number) {
    this.ensureEngine().click(when)
  }

  // ---- loading songs ---------------------------------------------------------

  private loadSeq = 0

  /**
   * Before any song opens: nothing of the previous one carries over. Playback stops,
   * a running test is dropped (not scored), the results' window and your take go,
   * and lyrics work still running for the old song is cancelled. Returns this load's
   * number: a load that's been overtaken by a newer one stops quietly.
   */
  private beginLoad(): number {
    const seq = ++this.loadSeq
    this.reviewSeq++
    const e = this.engine
    if (e?.playing) e.pause()
    if (this.snap.session) {
      this.sessionEval = null
      this.set({ session: false })
    }
    this.endTake()
    this.dropEmbed()
    this.sessionTake = false
    this.recChunks = []
    if (e) {
      e.window = null
      e.loop = null
      e.setVoice(null)
    }
    this.lastTake = null
    this.frames = []
    this.ghost = []
    this.results.clear()
    this.reviewCache = null
    this.fxId++ // a voice-effects render still running for the old take is ignored
    this.lyricsJob++
    this.statusTasks.clear() // the last song's lyric work: its messages go with it
    this.set({
      lastResult: null, autoSync: null, focus: null, replay: false, canReplay: false, preparing: false, playSoon: false, resultsView: 'results', resultMode: null, topRank: null, viewing: null, challenge: null,
      voiceFxBusy: false, lyricsStatus: null, lyricPos: { line: -1, word: -1 }, loop: null,
    })
    return seq
  }

  /** Back to the start ("what are we singing today?"): the song stops and closes. */
  goHome() {
    this.beginLoad()
    this.set({ track: null, autoSync: null, busy: null, busyProgress: null, busyDetail: null, playing: false, phrases: [], phrase: -1, breaths: [], lyrics: [], lyricsShown: [], attempts: [], error: null })
  }

  async loadDemo() {
    const seq = this.beginLoad()
    this.analyzerId = null
    await this.loadTrack(demoTrack(), demoSource, 'rendering demo', seq)
  }

  /**
   * Open an analysed song. Every song streams from Lemody's server (the files live on
   * the VPS) — nothing is stored on the phone.
   */
  async loadAnalyzed(id: string) {
    const seq = this.beginLoad()
    this.set({ busy: 'loading song', error: null })
    try {
      const raw = await analyzer.reference(id)
      if (seq !== this.loadSeq) return // another song was opened meanwhile
      // YouTube titles carry cast lists, "8K Video Song" etc.: keep the song name and singer
      const ref = { ...raw, ...tidyTitle(raw.title, raw.artist) }
      this.analyzerId = id
      // Songs from YouTube take their sound from the song's own video: nothing of the recording
      // is downloaded from Lemody. If that video can't play here, the song plays from Lemody's copy.
      const viaVideo = id.startsWith('yt-') && !this.embedBlocked.has(id)
      if (viaVideo) {
        const emb = this.songVideo(id, ref.video)
        emb.onFail = () => void this.embedFailed(id)
        emb.onNote = (text) => this.toast(text, 3000)
        this.embed = emb
        emb.volume(this.snap.settings.backingVolume) // (the volume you set, from the start)
        this.ensureEngine().setLink(emb)
        this.applyVolumes()
      }
      await this.loadTrack(ref, viaVideo ? embedSource(ref.duration) : this.stemsFor(id, ref.duration), viaVideo ? 'opening song' : 'loading audio', seq)
      if (seq !== this.loadSeq) return
      // on your song list (in your account), so it's one tap away on any device
      if (!ref.featured && this.analyzerId === id) {
        events.emit('songAdded', { id, title: ref.title, artist: ref.artist, duration: ref.duration, addedAt: Date.now() })
      }
    } catch (e) {
      const missing = e instanceof ApiError && e.status === 404
      // listed but not ready to sing yet: a window to ask for it (an upload that's gone: just say so)
      if (missing && id.startsWith('yt-')) showMissing(id)
      this.set({ busy: null, error: !missing ? (e as Error).message : id.startsWith('yt-') ? null : 'This song isn’t in Lemody.' })
    }
  }

  /** Lemody's own copy of a song's sound (stems, streamed from the server). */
  private stemsFor(id: string, duration: number): AudioSource {
    const fetchStem = async (ctx: BaseAudioContext, stem: 'backing' | 'vocals', signal: AbortSignal) => {
      const url = analyzer.stemUrl(id, stem, 1, 0, await analyzer.audioKey(id))
      const res = await this.fromAnalyzer(id, () => fetch(url, { signal }))
      // The song opens once its first part has arrived; the rest loads while you sing.
      const head = Math.min(duration, Math.max(OPEN_MIN_SEC, duration * OPEN_SHARE))
      const track = await streamStem(ctx, res, signal, (got, total) => {
        if (total) this.stemProgress(stem, Math.min(1, got / total / OPEN_SHARE) * 0.5, '')
      }, () => this.fromAnalyzer(id, () => fetch(url, { signal, cache: 'no-store' }))) // again, never from a cached cut-short copy
      await new Promise<void>((resolve, reject) => {
        const check = () => {
          this.stemProgress(stem, Math.min(1, track.loaded / head), '')
          if (signal.aborted) return (off(), reject(new DOMException('aborted', 'AbortError')))
          if (track.done || track.loaded >= head) return (off(), resolve())
        }
        const off = track.subscribe(check)
        check()
      })
      return track
    }
    const stretching = (f: number) => {
      if (this.snap.busy) this.set({ busyProgress: f, busyDetail: null })
    }
    return analyzerSource(duration, fetchStem, stretching)
  }

  /** Whether the sound comes from the song's own video right now (not in the results). */
  get embedding(): boolean {
    return !!this.embed && !!this.snap.caps?.embed
  }

  private switching: Promise<void> = Promise.resolve()

  /**
   * The results play your take with the music, which the video can't do: for them the sound is
   * Lemody's own copy again, as it always was. Going back to practice returns to the video.
   */
  private useStems(): Promise<void> {
    return (this.switching = this.switching.then(async () => {
      const id = this.analyzerId
      const track = this.snap.track
      const e = this.engine
      if (!this.embedding || !id || !track || !e) return
      const speed = this.snap.speed
      e.setLink(null)
      // the results are on screen already: they change over once, now, and the music arrives
      // behind them with nothing covering the graph and the song staying where it is
      const caps = this.snap.caps
      this.set({ caps: caps && { ...caps, hasGuide: true, embed: false } })
      this.stemFrac = { backing: 0, vocals: 0 }
      try {
        const source = this.stemsFor(id, track.duration)
        await e.setSource(source, e.time())
        if (speed !== 1) await e.setVariant(speed, 0)
        if (!source.hasGuide && this.analyzerId === id) {
          // no recording of the original singer is kept for this song: only your take and the music
          const c = this.snap.caps
          this.set({ caps: c && { ...c, hasGuide: false }, listenSource: 'me' })
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError' && this.analyzerId === id && this.embed) {
          // no music-only copy of this song (and no karaoke video for it): your take is heard with the
          // original song, from its own video
          try {
            await e.setSource(embedSource(track.duration), e.time())
            e.setLink(this.embed)
            const c = this.snap.caps
            this.set({ caps: c && { ...c, hasGuide: false, embed: true }, listenSource: 'me' })
          } catch {
            this.toast('The song could not be loaded for listening back.', 3500)
          }
        }
      }
      if (this.analyzerId === id) this.applyVolumes()
    }))
  }

  /** The karaoke video to play under the results, when the song has one that can play here. */
  private karaokeFor(): { video: string; offset: number } | null {
    const k = this.snap.track?.karaoke
    const id = this.analyzerId
    if (!k || !id || !this.embedding || this.karaokeBlocked.has(id)) return null
    return k
  }

  /**
   * Results with a karaoke video: the video of the song's music alone plays under your take, in the
   * song's own timing (its offset), so nothing of Lemody's own copy of the music is needed.
   */
  private useKaraoke(k: { video: string; offset: number }): Promise<void> {
    return (this.switching = this.switching.then(async () => {
      const id = this.analyzerId
      const e = this.engine
      if (!id || !e || !this.embedding) return
      e.setLink(null)
      // the song's own video stays, playing beside the karaoke video: "song" shows and plays it
      const song = this.embed && this.embed.videoId === (this.snap.track?.video?.id ?? id.slice(3)) && !this.embed.failed ? this.embed : null
      if (!song) this.embed?.destroy()
      const emb = new EmbedAudio(k.video)
      emb.offset = k.offset
      emb.holdPicture = true
      emb.onFail = () => void this.karaokeFailed(id)
      emb.onNote = (text) => this.toast(text, 3000)
      this.embed = emb
      this.songEmbed = song
      this.videoActive = false
      if (song) {
        song.holdPicture = true
        song.onFail = () => {
          // the song's own video stopped working: the cover goes on alone
          this.pair?.show(true)
          const c = this.snap.caps
          this.set({ caps: c && { ...c, hasGuide: false }, listenSource: 'me' })
        }
        this.pair = new EmbedPair(emb, song)
        this.pair.volume(this.snap.settings.backingVolume)
        e.setLink(this.pair)
      } else {
        emb.volume(this.snap.settings.backingVolume)
        e.setLink(emb)
      }
      this.karaokeOn = true
      const c = this.snap.caps
      this.set({ caps: c && { ...c, hasGuide: !!song, embed: true } }) // the picture shows the karaoke video now
      this.applyVolumes()
    }))
  }

  /** The karaoke video would not play (blocked, or no connection): the results use Lemody's copy of the music. */
  private async karaokeFailed(id: string) {
    if (this.analyzerId !== id || !this.karaokeOn) return
    this.karaokeBlocked.add(id)
    const e = this.engine
    if (!e) return
    const wasPlaying = e.playing
    // your take is heard with the song's own video instead
    this.backToSongVideo(id)
    const c = this.snap.caps
    this.set({ caps: c && { ...c, hasGuide: true, embed: true }, listenSource: 'me' })
    this.applyVolumes()
    if (wasPlaying && this.analyzerId === id) await e.play().catch(() => {})
  }

  /** Back from results that used a karaoke video: the song's own video again, in place. */
  private useMainAgain(): Promise<void> {
    return (this.switching = this.switching.then(async () => {
      const id = this.analyzerId
      const e = this.engine
      if (!id || !e || !this.karaokeOn) return
      this.backToSongVideo(id)
      this.applyVolumes()
      this.set({})
    }))
  }

  private useVideoAgain(): Promise<void> {
    return (this.switching = this.switching.then(async () => {
      const track = this.snap.track
      const e = this.engine
      if (!this.embed || this.embedding || !track || !e) return
      const speed = this.snap.speed
      e.setLink(this.embed)
      await e.setSource(embedSource(track.duration), e.time())
      if (speed !== 1) await e.setVariant(speed, 0)
      const caps = this.snap.caps
      this.set({ caps: caps && { ...caps, hasGuide: false, embed: true } })
      this.applyVolumes()
    }))
  }

  /** Leave the karaoke video: the song's own video (the one already playing beside it, or a new one) is the sound again. */
  private backToSongVideo(id: string) {
    const e = this.engine
    e?.setLink(null)
    this.embed?.destroy()
    let emb = this.songEmbed
    this.songEmbed = null
    this.pair = null
    this.karaokeOn = false
    if (!emb || emb.failed) {
      emb?.destroy()
      emb = this.songVideo(id, this.snap.track?.video)
    }
    emb.onFail = () => void this.embedFailed(id)
    emb.onNote = (text) => this.toast(text, 3000)
    this.embed = emb
    this.videoActive = false
    emb.volume(this.snap.settings.backingVolume)
    e?.setLink(emb)
  }

  private dropEmbed() {
    this.songEmbed?.destroy()
    this.songEmbed = null
    this.pair = null
    if (!this.embed) return
    this.engine?.setLink(null)
    this.embed.destroy()
    this.embed = null
    this.karaokeOn = false
    this.videoActive = false
  }

  /** The song's own video: its YouTube video, or (where that one won't play on other sites) another upload of it that does. */
  private songVideo(id: string, alt?: { id: string; offset: number }): EmbedAudio {
    const emb = new EmbedAudio(alt?.id ?? id.slice(3))
    emb.offset = alt?.offset ?? 0
    return emb
  }

  /** The video would not play (blocked for embedding, or no connection to it): the song plays from Lemody's copy. */
  private async embedFailed(id: string) {
    if (this.analyzerId !== id || !this.embed) return
    void analyzer.embedFail(id, this.embed.failCode) // so Lemody finds a copy of the song that plays here
    this.embedBlocked.add(id)
    // the song opens again with Lemody's sound and carries on as you were: the same place, playing
    // if you'd pressed play, your test (nothing was sung yet) or the take you opened
    const e = this.engine
    const at = e?.time() ?? 0
    const playing = !!e && (e.playing || e.buffering)
    const testing = this.snap.session
    const take = this.snap.viewing?.id
    await (take ? this.openTopTake(take) : this.loadAnalyzed(id))
    if (!e || this.analyzerId !== id || !this.snap.track || this.snap.error) return
    this.toast('The video can’t play here, so you’re hearing Lemody’s own copy', 3500)
    if (testing) return this.startTest(at, true)
    if (!take && at > 0.5) this.seek(at)
    if (playing) await e.play()
  }

  private stemFrac = { backing: 0, vocals: 0 }
  private stemDetail = { backing: '', vocals: '' }
  private lastProgress = 0

  /** Both stems load side by side: the bar shows their average, the text the one that's behind. */
  private stemProgress(stem: 'backing' | 'vocals', frac: number, detail: string) {
    this.stemFrac[stem] = Math.max(this.stemFrac[stem], frac)
    this.stemDetail[stem] = detail
    const t = performance.now()
    if (t - this.lastProgress < 80 && frac < 1) return // ~12 updates a second is plenty
    this.lastProgress = t
    const fr = this.stemFrac
    const behind = fr.backing <= fr.vocals ? 'backing' : 'vocals'
    const which = behind === 'backing' ? 'music' : 'vocals'
    const text = this.stemDetail[behind]
    // downloading: one count for both stems; converting / decoding: the stem that's behind
    const label = !text ? null : text.startsWith('downloading') ? text : `${which} · ${text}`
    this.snap = { ...this.snap, busyProgress: (fr.backing + fr.vocals) / 2, busyDetail: label }
    this.listeners.forEach((l) => l())
  }

  /** A request to the analyzer about a song. */
  private async fromAnalyzer(_id: string, req: () => Promise<Response>): Promise<Response> {
    const res = await req()
    if (!res.ok) throw new Error(res.status === 404 ? 'This song can’t be played right now.' : 'The song didn’t load. Please try again in a moment.')
    return res
  }

  async loadLocalFile(file: File) {
    const seq = this.beginLoad()
    this.analyzerId = null
    this.set({ busy: 'decoding audio', error: null })
    try {
      const ctx = this.ensureEngine().ctx
      const buffer = await ctx.decodeAudioData(await file.arrayBuffer())
      if (seq !== this.loadSeq) return
      const track: ReferenceTrack = {
        id: `local-${file.name}-${file.size}`,
        title: file.name.replace(/\.[^.]+$/, ''),
        duration: buffer.duration,
        notes: [],
        lyrics: [],
        lyricsTiming: 'none',
        sourceType: 'upload',
        analysisStatus: 'partial',
        melodySource: 'none',
        beatsPerBar: 4,
        warnings: ['No reference melody yet. Import a chart (UltraStar .txt / MIDI) or analyse it with the local analyzer.'],
      }
      await this.loadTrack(track, fileSource(buffer), 'loading', seq)
    } catch (e) {
      this.set({ busy: null, error: 'This audio file can’t be opened. Try an MP3, M4A or WAV.' })
    }
  }

  private async loadTrack(track: ReferenceTrack, source: AudioSource, busy: string, seq = this.loadSeq) {
    const engine = this.ensureEngine()
    this.endTake()
    this.set({ busy, error: null, lastResult: null })
    try {
      await engine.setSource(source)
      if (seq !== this.loadSeq) return // overtaken by a newer song: that one sets everything up
      this.baseTrack = track
      this.prefs = persist.song(track.id)
      events.emit('songOpened', track.id) // your account may have newer data for it (see applyCloudPrefs)
      this.frames = []
      this.ghost = []
      this.results.clear()
      this.lastTake = null
      engine.setVoice(null)
      engine.loop = null
      engine.window = null
      engine.metronome = false
      this.set({
        caps: { canSpeed: source.canSpeed, canTranspose: source.canTranspose, hasGuide: source.hasGuide, embed: !!this.embed },
        busy: null,
        speed: 1,
        transpose: 0,
        loop: null,
        metronome: false,
        attempts: (this.prefs.attempts ?? []).filter((a) => a.scores),
        offsetMs: this.prefs.offsetMs ?? 0,
        canReplay: false,
        replay: false,
        session: false,
        focus: null,
        lastResult: null,
        resultsView: 'results',
        lyricPos: { line: -1, word: -1 },
      })
      this.sessionEval = null
      this.rebuildTrack()
      this.startLoop()
      void this.autoLyrics()
    } catch (e) {
      if ((e as Error).name !== 'AbortError') this.set({ busy: null, error: (e as Error).message })
    }
  }

  /** Apply per-song overrides (chart, offset, lyrics, breaths) to the base track. */
  private rebuildTrack() {
    const base = this.baseTrack
    if (!base) return
    let t: ReferenceTrack = base
    if (this.prefs.chart) t = applyChart(t, this.prefs.chart.notes, this.prefs.chart.source, this.prefs.chart.tempo)
    const off = (this.prefs.offsetMs ?? 0) / 1000
    if (off) {
      t = {
        ...t,
        notes: t.notes.map((n) => ({ ...n, startTime: n.startTime + off, endTime: n.endTime + off })),
        contour: t.contour ? { ...t.contour, t0: t.contour.t0 + off } : undefined,
        loudness: t.loudness ? { ...t.loudness, t0: t.loudness.t0 + off } : undefined,
      }
    }
    // Words fitted to where the separated vocal is actually sounding (analysed songs:
    // charts and the demo are exact). Songs without a vocal envelope stay as they were.
    const timedWords = withWordTiming(this.prefs.lyrics ?? t.lyrics, t.notes)
    const env = t.loudness ?? t.contour
    const lyrics = this.prefs.chart ? timedWords : alignToVoice(timedWords, voicedSpans(env), {}, voicedSpans(env, FINE_VOICE))
    // Analysed melodies only (charts and the demo are exact): use the lyrics as a gentle
    // hint and hide "vocal" notes that sit well away from any sung line.
    if (!this.prefs.chart && t.contour) {
      const g = lyricGate(t.notes, lyrics)
      if (g.spans) t = { ...t, notes: g.notes, voiceSpans: g.spans }
    }
    const phrases = buildPhrases(t.notes)
    const manual = this.prefs.breaths ?? []
    const suggested = suggestBreaths(phrases).filter((s) => !manual.some((m) => Math.abs(m.time - s.time) < 0.5))
    const e = this.engine
    if (e) {
      e.tempo = t.tempo ?? null
      e.firstBeat = t.firstBeat ?? 0
      e.beatsPerBar = t.beatsPerBar ?? 4
    }
    this.results.clear()
    const loud = t.notes.map((n) => n.loudness).filter((v): v is number => v !== undefined)
    this.refLoudMedian = loud.length ? median(loud) : 0
    this.set({ track: t, lyrics, lyricsShown: this.inScript(lyrics), phrases, breaths: [...manual, ...suggested].sort((a, b) => a.time - b.time) })
  }

  private savePrefs(patch: Partial<SongPrefs>) {
    if (!this.baseTrack) return
    this.prefs = persist.saveSong(this.baseTrack.id, { ...this.prefs, ...patch })
  }

  async importChart(file: File) {
    if (!this.baseTrack) {
      this.set({ error: 'Load the song audio first, then import its chart.' })
      return
    }
    try {
      const name = file.name.toLowerCase()
      if (name.endsWith('.txt')) {
        const c = parseUltraStar(await file.text())
        this.savePrefs({ chart: { notes: c.notes, source: 'UltraStar chart', tempo: c.bpm / 4 >= 40 ? c.bpm / 4 : undefined } })
      } else if (/\.(mid|midi|kar)$/.test(name)) {
        const c = parseMidi(await file.arrayBuffer())
        this.savePrefs({ chart: { notes: c.notes, source: `MIDI (${c.trackName})`, tempo: c.tempo } })
      } else {
        throw new Error('Unsupported chart. Use UltraStar .txt, .mid, .midi or .kar')
      }
      this.rebuildTrack()
    } catch (e) {
      this.set({ error: (e as Error).message })
    }
  }

  clearChart() {
    this.savePrefs({ chart: undefined })
    this.rebuildTrack()
  }

  async importLyrics(file: File) {
    const text = await file.text()
    this.setLyrics(file.name.toLowerCase().endsWith('.lrc') || /\[\d+:\d+/.test(text) ? parseLrc(text) : plainTextToLines(text))
  }

  /**
   * Replace the lyrics; words get estimated timing now and real alignment in the
   * background. Lyrics with no timing at all (pasted text, a video's description) are
   * first timed to the singer line by line. `mine`: the singer chose them (kept for good).
   */
  setLyrics(lines: LyricLine[], align = true, mine = true) {
    const timed = withWordTiming(lines, this.baseTrack?.notes ?? [])
    const t = this.baseTrack
    this.savePrefs({ lyrics: timed, lyricsMine: mine, lyricsFor: mine || !t ? undefined : lyricsKey(t) })
    this.rebuildTrack()
    this.set({ lyricPos: { line: -1, word: -1 } })
    // a new job only when work starts here (a caller's own job must stay current)
    if (lines.length && lines.every((l) => l.start === null)) void this.timePlainLyrics(++this.lyricsJob, mine)
    else if (align) void this.alignWords(++this.lyricsJob)
  }

  // Lyric work shows one line of status ("finding lyrics", "timing words" …). Each task
  // owns its own message and always takes it away when it ends — however it ends, even
  // after a newer task took over — so a finished task never leaves its message behind.
  private statusTasks = new Map<number, string>()
  private statusSeq = 0
  private lyricTask(text: string) {
    const id = ++this.statusSeq
    this.statusTasks.set(id, text)
    this.showLyricStatus()
    return {
      update: (t: string) => {
        if (!this.statusTasks.has(id)) return
        this.statusTasks.set(id, t)
        this.showLyricStatus()
      },
      end: () => {
        if (this.statusTasks.delete(id)) this.showLyricStatus()
      },
    }
  }
  private showLyricStatus() {
    const latest = [...this.statusTasks.values()].pop() ?? null
    if (latest !== this.snap.lyricsStatus) this.set({ lyricsStatus: latest })
  }

  /** Plain lyrics → each line timed to the vocal (on the analyzer), with its words. */
  private async timePlainLyrics(job: number, mine: boolean) {
    const id = this.analyzerId
    if (!id) return
    const texts = this.snap.lyrics.map((l) => l.text)
    const task = this.lyricTask('timing the lyrics to the singer')
    try {
      for (let tries = 0; tries < 300; tries++) {
        if (job !== this.lyricsJob) return
        const r = await analyzer.alignPlain(id, texts)
        if (job !== this.lyricsJob) return
        if (r.status === 'done' && r.lines) {
          const lines: LyricLine[] = r.lines.map((l, i) => ({
            id: `a${i}-${Date.now().toString(36)}`, start: l.start, end: l.end, text: l.text, verified: false,
            ...(l.words ? { words: l.words, wordsSource: 'aligned' as const } : {}),
          }))
          task.end()
          this.setLyrics(lines, false, mine)
          return
        }
        if (r.status === 'failed') {
          this.set({ lyricsNote: `couldn't time these lyrics: ${r.error ?? 'unknown error'}` })
          break
        }
        if (r.message) task.update(r.message)
        await new Promise((res) => setTimeout(res, 2000))
      }
    } catch {
      /* analyzer offline */
    } finally {
      task.end()
    }
  }

  /** On load: fetch synced lyrics if the song has none, then time the words to the singer. */
  private async autoLyrics() {
    const job = ++this.lyricsJob
    const track = this.snap.track
    if (!track || !this.analyzerId) return
    // lyrics found automatically for an older name of this song (it was renamed), or the
    // server has newer ones (found, pasted in admin, transcribed since): look again. A
    // singer's own lyrics are never replaced.
    const newer = !!this.baseTrack?.lyricsAt && this.baseTrack.lyricsAt > (this.prefs.lyricsAt ?? 0)
    if (this.prefs.lyrics && !this.prefs.lyricsMine && this.baseTrack && (this.prefs.lyricsFor !== lyricsKey(this.baseTrack) || newer)) {
      this.savePrefs({ lyrics: undefined, lyricsFor: undefined })
      this.rebuildTrack()
    }
    if (!this.snap.lyrics.length) {
      const finding = this.lyricTask('finding lyrics')
      let lines: LyricLine[] = []
      let preparedAt: number | undefined
      try {
        const vid = this.analyzerId.startsWith('yt-') ? this.analyzerId.slice(3) : undefined
        const r = await analyzer.lyrics(track.title, track.artist ?? '', track.duration, vid, this.analyzerId ?? undefined)
        // Already in the script the singer reads? Take a version with the same timing in that script.
        const want = this.snap.settings.lyricsScript
        const alt =
          want !== 'original' && r.script !== want
            ? r.candidates.find((c) => c.synced && c.script === want && c.duration && Math.abs(c.duration - track.duration) <= 2)
            : undefined
        const pick = alt ?? r
        preparedAt = r.preparedAt
        if (!alt && r.timed?.some((l) => l.start !== null)) {
          // found and timed to the singer ahead of time: line and word timing ready to use
          lines = r.timed.map((l, i) => ({
            id: `t${i}-${Date.now().toString(36)}`, start: l.start, end: l.end, text: l.text, verified: false,
            ...(l.words?.length ? { words: l.words, wordsSource: 'aligned' as const } : {}),
          }))
        } else if (pick.synced) lines = parseLrc(pick.synced)
        else if (pick.plain) lines = plainTextToLines(pick.plain)
        if (lines.length) this.toast(`Lyrics from ${pick.source}`)
      } catch {
        /* offline or not found — the lyrics area offers manual entry */
      } finally {
        finding.end()
      }
      if (job !== this.lyricsJob) return
      if (!lines.length) return
      this.setLyrics(lines, false, false)
      this.savePrefs({ lyricsAt: preparedAt ?? this.baseTrack?.lyricsAt })
      if (lines.every((l) => l.start === null)) return // being timed to the singer (timePlainLyrics)
    }
    await this.alignWords(job)
  }

  /** Ask the analyzer to force-align each line's words to the isolated vocal; merge when done. */
  private async alignWords(job: number) {
    const id = this.analyzerId
    if (!id) return
    const lines = this.snap.lyrics
    const todo = lines
      .map((l, i) => ({ l, i, end: lineEnd(lines, i) }))
      .filter((x) => x.l.start !== null && x.l.wordsSource !== 'aligned' && x.l.wordsSource !== 'chart')
    if (!todo.length) return
    const payload = todo.map((x) => ({ start: x.l.start!, end: x.end, text: x.l.text }))
    const task = this.lyricTask('timing words')
    try {
      await this.fromAnalyzer(id, () => fetch(`/api/songs/${id}/status`))
      for (let tries = 0; tries < 400; tries++) {
        if (job !== this.lyricsJob) return
        const r = await analyzer.align(id, payload)
        if (job !== this.lyricsJob) return
        if (r.status === 'done' && r.lines) {
          const merged = [...this.snap.lyrics]
          todo.forEach((x, k) => {
            const w = r.lines![k]
            if (w && w.length && merged[x.i]?.text === x.l.text) merged[x.i] = { ...merged[x.i], words: w, wordsSource: 'aligned' }
          })
          this.savePrefs({ lyrics: merged })
          this.rebuildTrack()
          this.set({ lyricsNote: null })
          break
        }
        if (r.status === 'failed') {
          this.set({ lyricsNote: r.error ?? 'word alignment failed' })
          break
        }
        if (r.status === 'unavailable') break // this server doesn't time words: estimated timing stays
        if (r.message) task.update(r.message)
        await new Promise((res) => setTimeout(res, 2000))
      }
    } catch {
      /* analyzer offline — estimated timing stays */
    } finally {
      task.end()
    }
  }

  // ---- lyrics script (English letters / Hindi / Urdu) ---------------------------

  /** converted line text per "script\0original text"; null = can't be converted */
  private scriptCache = new Map<string, string | null>()
  private scriptPending = new Set<string>()
  /** lines whose conversion failed (analyzer offline): not asked again until the script setting changes */
  private scriptGaveUp = new Set<string>()
  /** lines already asked twice (one retry after a failure) */
  private scriptRetried = new Set<string>()

  /** The lyrics in the chosen script, from the cache; asks the analyzer for lines it hasn't converted yet. */
  private inScript(lines: LyricLine[]): LyricLine[] {
    const to = this.snap.settings.lyricsScript
    if (to === 'original' || !lines.length) {
      if (this.snap.lyricsNote?.startsWith('script:')) this.snap = { ...this.snap, lyricsNote: null }
      return lines
    }
    const todo: string[] = []
    let failed = 0
    let offline = 0
    const out = lines.map((l) => {
      const k = `${to}\0${l.text}`
      if (!this.scriptCache.has(k)) {
        if (this.scriptGaveUp.has(k)) offline++
        else if (l.text.trim() && !this.scriptPending.has(k)) todo.push(l.text)
        return l
      }
      const v = this.scriptCache.get(k)
      if (v === null || v === undefined) {
        failed++
        return l
      }
      return v === l.text ? l : retextLine(l, v)
    })
    if (todo.length) void this.convertScript(to, todo)
    // Lines that stay as written get a plain note (shown under the lyrics), so it never
    // looks like a glitch: "script:<short>|<why>"
    const name = to === 'latin' ? 'English' : to === 'deva' ? 'Hindi script' : 'Urdu script'
    const total = lines.filter((l) => l.text.trim()).length
    const miss = failed + offline
    const short = !miss ? '' : miss >= total ? `can't show these lyrics in ${name} — shown as written` : `${miss} of ${total} lines can't be shown in ${name} — shown as written`
    const why = offline && !failed
      ? 'Converting needs the Lemody server, which couldn\'t be reached just now. Pick the script again in a moment to retry.'
      : to === 'latin'
        ? 'These lines couldn\'t be written in English right now, so they\'re shown as they are.'
        : `These lines are in a script that can't be turned into ${name} reliably (Urdu script leaves out most vowels; other languages aren't written in it), so they're shown as they are.`
    const note = miss ? `script:${short}|${why}` : null
    if (note !== this.snap.lyricsNote && (note || this.snap.lyricsNote?.startsWith('script:'))) this.snap = { ...this.snap, lyricsNote: note }
    return out
  }

  private async convertScript(to: 'latin' | 'deva' | 'urdu', texts: string[]) {
    const keys = texts.map((t) => `${to}\0${t}`)
    keys.forEach((k) => this.scriptPending.add(k))
    const task = this.lyricTask('converting lyrics')
    try {
      const r = await analyzer.script(texts, to)
      keys.forEach((k, i) => this.scriptCache.set(k, r.lines[i] ?? null))
    } catch {
      // a moment's hiccup (network, a busy server): try once more before giving up
      const again = keys.filter((k) => !this.scriptRetried.has(k))
      keys.forEach((k) => (this.scriptRetried.has(k) ? this.scriptGaveUp.add(k) : this.scriptRetried.add(k)))
      if (again.length) setTimeout(() => this.set({ lyricsShown: this.inScript(this.snap.lyrics) }), 3000)
      else this.toast('The lyrics couldn’t be converted. Try again in a moment')
    } finally {
      keys.forEach((k) => this.scriptPending.delete(k))
      task.end()
    }
    this.set({ lyricsShown: this.inScript(this.snap.lyrics) })
  }

  resetLyrics() {
    this.refindLyrics()
  }

  /** Forget the lyrics this song has (yours or found) and look them up again. */
  refindLyrics() {
    this.savePrefs({ lyrics: undefined, lyricsMine: undefined, lyricsFor: undefined })
    this.rebuildTrack()
    void this.autoLyrics()
  }

  setOffset(ms: number) {
    this.savePrefs({ offsetMs: ms })
    this.set({ offsetMs: ms })
    this.rebuildTrack()
  }

  /** Add a breath mark at the playhead — or remove one that's already right there. */
  addBreath(time = this.heardTime()) {
    if (!this.baseTrack) return
    if (!this.snap.settings.showBreaths) this.updateSettings({ showBreaths: true })
    const existing = this.prefs.breaths ?? []
    const near = existing.find((b) => Math.abs(b.time - time) < 0.5)
    if (near) {
      this.savePrefs({ breaths: existing.filter((b) => b !== near) })
      this.rebuildTrack()
      return this.toast(`Breath mark removed at ${formatTime(time)}`)
    }
    this.savePrefs({ breaths: [...existing, { id: `m${Date.now().toString(36)}`, time, kind: 'manual' as const }] })
    this.rebuildTrack()
    this.toast(`Breath mark added at ${formatTime(time)}`)
  }

  /** A short message near the bottom that fades away — feedback for actions with no other visible effect. */
  setChallenge(score: number | null) {
    this.set({ challenge: score })
  }

  /** What the "share my score" card shows: the last take, its scores, the melody and the voice. */
  shareInfo(parts: [string, number | null][]): ShareInfo | null {
    const r = this.snap.lastResult
    const track = this.snap.track
    const take = this.lastTake
    if (!r || !track || r.overall.score === null) return null
    return {
      title: track.title,
      artist: track.artist ?? null,
      score: r.overall.score,
      parts: parts.filter((p): p is [string, number] => p[1] !== null),
      notes: track.notes,
      frames: take?.frames ?? [],
      from: take?.from ?? 0,
      to: take?.to ?? track.duration,
      songId: this.analyzerId,
    }
  }

  toast(text: string, ms = 1800) {
    const id = Date.now()
    this.set({ toast: { id, text } })
    setTimeout(() => this.snap.toast?.id === id && this.set({ toast: null }), ms)
  }

  removeBreath(id: string) {
    this.savePrefs({ breaths: (this.prefs.breaths ?? []).filter((b) => b.id !== id) })
    this.rebuildTrack()
  }

  /** Promote a suggested breath to a verified manual one. */
  confirmBreath(b: BreathMark) {
    this.addBreath(b.time)
  }

  // ---- transport ------------------------------------------------------------

  async togglePlay() {
    const e = this.engine
    if (!e || !this.snap.track) return
    this.scrollResume = false // your own press decides
    if (this.snap.preparing) return this.set({ playSoon: !this.snap.playSoon })
    if (e.buffering) return e.pause() // waiting for the song: stop waiting
    if (e.playing) {
      e.pause()
      // In a test, pausing keeps the take open — resume continues the same test.
      if (!this.snap.session) this.endTake()
    } else {
      await e.play()
    }
  }

  /**
   * Start a test from the playhead (or from the start of the last test when
   * you're looking at its results). Turns the mic on if needed.
   */
  async startTest(at?: number, /** the same test, started again (its video failed): counted once */ again = false) {
    const e = this.engine
    if (!e || !this.snap.track || this.snap.session) return
    this.embed?.prime() // inside the tap, before the microphone question
    const restartAt = at ?? (this.snap.lastResult && this.lastTake ? Math.max(0, this.lastTake.from - 0.5) : null)
    this.leaveReview()
    if (!this.mic.active) {
      await this.toggleMic()
      if (!this.mic.active) return // permission denied etc. — the error is shown
    }
    await this.switching // back on the song's video, if the results had changed it
    if (e.playing) e.pause()
    this.endTake() // drop the practice line
    this.sessionTake = false // a new test: nothing of an earlier one is spliced into it
    if (restartAt !== null) e.seek(restartAt)
    this.sessionEval = null
    this.liveFix = null
    this.set({ session: true, lastResult: null, autoSync: null, delayHint: null, delayDone: null, resultsView: 'results', topRank: null, viewing: null })
    if (!again) void analyzer.countTest(false, 0, this.analyzerId, { title: this.snap.track?.title, artist: this.snap.track?.artist }) // most sung on Lemody; your profile
    await e.play()
  }

  /** Start a new test from the very beginning of the song. */
  startTestFromBeginning() {
    return this.startTest(0)
  }

  /** Jump to the start of the song (or of the sung section, on the results). */
  goToBeginning() {
    this.seek(this.snap.focus?.start ?? 0)
  }

  toggleTest() {
    return this.snap.session ? this.endSession() : this.startTest()
  }

  /**
   * End the running test — final: it's scored, the results are shown and your
   * take is loaded so ▶ plays it back. Playing again never adds to this test.
   */
  endSession() {
    if (!this.snap.session) return
    const e = this.engine
    if (e?.playing) {
      this.heardTime()
      e.pause()
    }
    this.endTake()
    this.sessionTake = false
    this.recChunks = []
    let ev = this.sessionEval
    this.sessionEval = null
    const st = this.snap.settings
    const live = this.liveFix // a delay already fixed while singing: shown with the results too
    this.liveFix = null
    this.set({ session: false, lastResult: ev, autoSync: live, delayHint: null, delayDone: null, resultsView: 'results', resultMode: { toleranceCents: st.toleranceCents, scoringMode: st.scoringMode } })
    // your whole line sits behind (or ahead of) the music — almost always headphone delay, not
    // your timing: line it up by itself (the take is scored again, and the next test starts in
    // sync), and say so in the results, with an undo
    if (ev && Math.abs(ev.timeOffsetMs) >= AUTO_SYNC_MS) {
      const before = st.latencyMs
      const was = this.latencySec
      const fixed = this.applySyncFix(ev.timeOffsetMs, true)
      if (fixed) {
        // what was really moved: the headphone delay stops at 0 and 500 ms, and undo must
        // put back exactly that much (with what was fixed while singing, if anything)
        this.set({ autoSync: { ms: Math.round((this.latencySec - was) * 1000) + (live?.ms ?? 0), before: live ? live.before : before } })
        ev = fixed
      }
    }
    if (ev) void this.enterReview()
    if (ev) {
      void analyzer.countTest(true, Math.max(0, ev.to - ev.from), this.analyzerId, {
        title: this.snap.track?.title, artist: this.snap.track?.artist, score: ev.overall.score,
        scores: { ...Object.fromEntries(Object.entries(ev.metrics).map(([k, m]) => [k, m.score])), overall: ev.overall.score },
      })
    }
    if (ev && this.analyzerId) {
      void analyzer.played(this.analyzerId) // counts towards Explore's most played
      void this.offerToTop(this.analyzerId, ev, { toleranceCents: st.toleranceCents, scoringMode: st.scoringMode })
    } else if (!ev) this.toast('That was too short to score')
  }

  // your take as you hear it back: as loud as the original singer is over the same part of
  // the song (pushed up or pulled down a little, softly limited), so you and they sound alike
  private levelled = new WeakMap<object, Float32Array>()
  private playable(take: { samples: Float32Array; from?: number; to?: number }): Float32Array {
    let x = this.levelled.get(take)
    if (!x) {
      const ref = take.from !== undefined && take.to !== undefined ? this.engine?.vocalLevel(take.from, take.to) : null
      this.levelled.set(take, (x = ref ? levelTake(take.samples, ref) : levelTake(take.samples)))
    }
    return x
  }

  /** Results mode: mic off, your take ready to play with the music (switch you / original any time). */
  private async enterReview() {
    const e = this.engine
    const take = this.lastTake
    if (!e || !take) return
    if (this.mic.active) {
      this.micOff()
      this.set({ mic: 'off', micError: null, muted: false })
    }
    this.mic.muted = false
    // Results only cover the part you sang: playback, seeking and the graph stay there. All of
    // it is set at once, before the music loads, so the screen changes a single time.
    const seq = ++this.reviewSeq
    const focus = { start: Math.max(0, take.from - 0.6), end: Math.min(e.duration, take.to + 0.6) }
    const karaoke = this.karaokeFor()
    // no karaoke video for this song (yet): your take is heard with the song's own video, which stays
    const ownVideo = !karaoke && this.embedding
    if (ownVideo && this.embed) {
      this.embed.holdPicture = true // nothing of the video shows before you press play
      const c = this.snap.caps
      this.set({ caps: c && { ...c, hasGuide: true } }) // "song": the same video without your voice
    }
    if (this.embedding && !karaoke && !ownVideo) e.setLink(null)
    e.window = focus
    // a long intro before the first note you were to sing: start just before the singing (⏮ still goes to the very start)
    const first = this.snap.track?.notes.find((n) => n.endTime > focus.start)?.startTime ?? focus.start
    e.seek(Math.min(focus.end, Math.max(focus.start, first - 3)))
    this.set({ replay: true, listenSource: 'me', focus, preparing: true, playSoon: false })
    // your take is heard with the music: a karaoke video that lines up with the song when there is one, else Lemody's own copy
    if (karaoke) await this.useKaraoke(karaoke)
    if (!this.karaokeOn && !ownVideo) await this.useStems()
    if (seq !== this.reviewSeq) return // left the results meanwhile
    const buf = e.ctx.createBuffer(1, take.samples.length, take.sampleRate)
    buf.copyToChannel(this.playable(take) as Float32Array<ArrayBuffer>, 0)
    e.setVoice({ buffer: buf, start: take.start })
    this.fxWorker().postMessage({ type: 'take', samples: this.playable(take).slice(), sampleRate: take.sampleRate } satisfies FxIn)
    e.voiceChain.set(this.snap.voiceFx)
    this.renderVoiceFx() // effects chosen on an earlier take carry over
    this.applyVolumes()
    const play = this.snap.playSoon
    this.set({ preparing: false, playSoon: false })
    if (play) await e.play()
  }
  private reviewSeq = 0

  /** ✕ on the results: back to practice (lyrics, options). */
  leaveReview() {
    if (this.engine?.playing) this.engine.pause()
    if (this.engine) this.engine.window = null
    this.reviewSeq++
    if (this.snap.preparing) this.engine?.cancelLoad() // its music is still on the way: not needed any more
    this.set({ focus: null, preparing: false, playSoon: false })
    this.exitReplay()
    if (this.embed) this.embed.holdPicture = false
    if (this.songEmbed) this.songEmbed.holdPicture = false
    void (this.karaokeOn ? this.useMainAgain() : this.useVideoAgain())
    // back to a clean practice view
    this.frames = []
    this.ghost = []
    this.results.clear()
    this.set({ lastResult: null, topRank: null, viewing: null })
    this.renderOnce()
  }

  // ---- today's top -------------------------------------------------------------------------

  /** A take scored at the difficulty and mode it was sung with: the very result its singer saw. */
  private topEval(take: RecordedTake, track: ReferenceTrack, mode: { toleranceCents: number; scoringMode: 'shape' | 'exact' }): Evaluation {
    return evaluate(track.notes, take.frames, take.from, take.to,
      { ...DEFAULT_EVAL, toleranceCents: mode.toleranceCents, exactEnabled: mode.scoringMode === 'exact' }, track.harmony, track.contour)
  }

  /**
   * A finished test that could make today's top: a library song, at least 10 seconds of
   * it, normal speed, the original key, and any score at all. It goes in with the
   * exact score on the singer's result; if that makes the 100, its result and pitch line
   * are sent so others can open it; the voice only if the singer then shares it.
   */
  private consentWait: ((ok: boolean) => void) | null = null

  /** Once: 13 or older, and the take (and its voice) may be stored for today's top. */
  private askTopConsent(): Promise<boolean> {
    if (this.snap.settings.topConsent) return Promise.resolve(true)
    this.consentWait?.(false)
    this.set({ topConsentAsk: true })
    return new Promise((res) => { this.consentWait = res })
  }

  answerTopConsent(ok: boolean) {
    if (ok) this.updateSettings({ topConsent: true })
    else this.updateSettings({ shareTop: false })
    const w = this.consentWait
    this.consentWait = null
    this.set({ topConsentAsk: false })
    w?.(ok)
  }

  /** Its place among takes of its own difficulty (the server's word if the board can't be read). */
  private placeToday(take: Parameters<typeof placeOn>[2], fallback: number): Promise<number> {
    return analyzer.top().then((d) => placeOn(d.entries, levelOf, take), () => fallback)
  }

  private async offerToTop(songId: string, ev: Evaluation, mode: { toleranceCents: number; scoringMode: 'shape' | 'exact' }) {
    const take = this.lastTake
    const track = this.snap.track
    if (!take || !track || !this.snap.settings.shareTop || this.snap.viewing) return
    if (take.speed !== 1 || take.transpose !== 0 || take.to - take.from < TOP_MIN_SECONDS) return
    const score = ev.overall.score
    if (score === null) return
    if (score < TOP_MIN_SCORE) return
    // you sang along for at least a little (a tenth) of the original singer's lines in that part (not just played it)
    if (sungShare(take.frames, track.notes, take.from, take.to) < TOP_SUNG_SHARE) return
    try {
      const sung = { score, songId, toleranceCents: mode.toleranceCents }
      const check = await analyzer.topCheck(score, songId, mode.toleranceCents)
      if (!check.rank || this.lastTake !== take) return
      const rank = await this.placeToday(sung, check.rank)
      if (this.lastTake !== take) return
      if (!(await this.askTopConsent()) || this.lastTake !== take) return
      // a guest goes on it too, as "a guest singer" (their voice stays with them)
      const guest = !signedIn()
      this.set({ topRank: { rank, level: mode.toleranceCents, id: null, saving: true, voice: guest ? 'no' : 'ask', guest } })
      const meta = {
        songId, title: track.title, artist: track.artist ?? null, score, seconds: take.to - take.from,
        from: take.from, to: take.to, start: take.start, keyOffset: ev.keyOffset,
        scores: { ...Object.fromEntries(Object.entries(ev.metrics).map(([k, m]) => [k, m.score])), overall: score },
        toleranceCents: mode.toleranceCents, scoringMode: mode.scoringMode,
      }
      const res = await analyzer.topSubmit(meta, JSON.stringify(packFrames(take.frames)))
      // the voice is saved at once, kept private: a signed-in singer can always play it back
      // and download their cover, even if they never answer the share question; a guest's
      // stays private (only Lemody's admin, reviewing today's top, can hear it)
      if (res.rank && res.id) this.saveTopVoice(res.id, take)
      const place = res.rank && res.id ? await this.placeToday({ ...sung, id: res.id }, res.rank) : null
      if (this.lastTake !== take) return
      this.set({ topRank: place ? { rank: place, level: mode.toleranceCents, id: res.id, saving: false, voice: guest ? 'no' : 'ask', guest } : null })
    } catch {
      if (this.lastTake === take) this.set({ topRank: null }) // offline etc.: it just doesn't count
    }
  }

  /** A guest on today's top: sign in, so next time it carries their name. */
  async signInFromTop() {
    await signInWithGoogle()
    if (signedIn()) this.set({ topRank: null })
  }

  /** "ok": the guest's note about today's top is closed (the take stays on it). */
  skipTop() {
    const top = this.snap.topRank
    if (top) this.set({ topRank: { ...top, seen: true } })
  }

  /** The voice for today's top, saved privately as soon as the take makes it. */
  private topVoice: { id: string; saved: Promise<boolean> } | null = null

  private saveTopVoice(id: string, take: RecordedTake) {
    const wav = wavOf(take.samples, take.sampleRate)
    const song = this.snap.track?.title ?? ''
    // A weak phone connection, or the server restarting for a moment, used to lose the
    // voice silently. Tried again for about two minutes; if it still can't be saved, the
    // reason goes to the server's log, so a missing voice is never a mystery.
    const saved = (async () => {
      let why = ''
      for (const wait of [0, 3_000, 10_000, 30_000, 60_000]) {
        if (wait) await new Promise((r) => setTimeout(r, wait))
        try {
          await analyzer.topShareVoice(id, wav, true)
          return true
        } catch (e) {
          why = (e as Error).message
          // refused for good (take gone, too big, not allowed): trying again won't help
          if (e instanceof ApiError && [400, 401, 403, 404, 413, 422].includes(e.status)) break
        }
      }
      void fetch('/api/songs/device/report', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'top voice', stage: 'upload', message: `voice for take ${id} (${(wav.size / 1048576).toFixed(1)} MB) not saved: ${why}`, song, ua: navigator.userAgent }),
      }).catch(() => {})
      return false
    })()
    this.topVoice = { id, saved }
  }

  /** The recording to send for this take: none when it's already saved on the server. */
  private async topVoiceToSend(id: string, take: RecordedTake): Promise<Blob | null> {
    if (this.topVoice?.id === id && (await this.topVoice.saved)) return null
    return wavOf(take.samples, take.sampleRate)
  }

  /**
   * On today's top: who may hear your voice — everyone (public) or only you (private).
   * Switches at once; the server is told in the background (in order, the last choice
   * wins), and only a failure is ever shown. The voice itself is already saved privately.
   */
  private voiceChoice: Promise<unknown> = Promise.resolve()

  setTopVoicePublic(share: boolean) {
    const take = this.lastTake
    const top = this.snap.topRank
    if (!take || !top?.id || top.guest) return
    const id = top.id
    this.set({ topRank: { ...top, voice: share ? 'shared' : 'private' } })
    this.voiceChoice = this.voiceChoice.then(async () => {
      try {
        // the recording only if the background save didn't get through
        await analyzer.topShareVoice(id, await this.topVoiceToSend(id, take), !share)
      } catch (e) {
        const now = this.snap.topRank
        if (now?.id === id) this.set({ topRank: { ...now, voice: 'ask' } })
        this.toast('That wasn’t saved. Please try again')
      }
    })
  }

  /** On today's top: let everyone hear your take. */
  shareTopVoice() {
    this.setTopVoicePublic(true)
  }

  /** On today's top with your voice kept private: saved so you can play it back, heard by no one else. */
  keepTopVoicePrivate() {
    this.setTopVoicePublic(false)
  }

  /** The results of a take: hear yourself — your voice with the music, from where you started singing. Again: pause. */
  async hearMyTake() {
    const e = this.engine
    if (!e || !this.snap.replay) return
    if (e.playing && this.snap.listenSource === 'me') return this.togglePlay()
    this.setListenSource('me')
    if (this.snap.preparing) return this.set({ playSoon: true })
    if (!e.playing) {
      this.goToBeginning()
      await e.play()
    }
  }

  /** Download your cover of a take on today's top: the whole song, your voice where you sang. */
  async downloadCover(id: string) {
    if (this.snap.coverMaking) return
    this.set({ coverMaking: true })
    try {
      if (this.topVoice?.id === id) await this.topVoice.saved // just sung: its voice may still be uploading
      const { blob, name } = await analyzer.topCover(id)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = name
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) {
      this.toast('Your cover couldn’t be downloaded. Please try again')
    } finally {
      this.set({ coverMaking: false })
    }
  }

  /** Open a take from today's top: its song, its full result, and the singer's voice to play (if shared). */
  async openTopTake(id: string) {
    this.set({ busy: 'opening the take', error: null })
    try {
      const t = await analyzer.topTake(id)
      const place = t.rank ? this.placeToday({ ...t, toleranceCents: t.meta.toleranceCents ?? null }, t.rank) : Promise.resolve(null) // an earlier day's take has none
      await this.loadAnalyzed(t.songId)
      const e = this.engine
      const track = this.snap.track
      if (!e || !track || this.analyzerId !== t.songId) return
      // no voice shared: a silent take, and the original singer plays instead
      let samples = new Float32Array(e.ctx.sampleRate)
      let sampleRate = e.ctx.sampleRate
      if (t.hasVoice) {
        this.set({ busy: 'loading their voice' })
        const audio = await e.ctx.decodeAudioData(await analyzer.topVoice(id))
        samples = audio.getChannelData(0)
        sampleRate = audio.sampleRate
      }
      const frames = unpackFrames(t.frames)
      const take: RecordedTake = {
        samples, sampleRate, start: t.meta.start, speed: 1, transpose: 0,
        from: t.meta.from, to: t.meta.to, frames,
      }
      this.lastTake = take
      this.frames = frames
      this.ghost = frames
      this.results.clear()
      this.reviewCache = null
      const rank = await place
      // scored exactly as its singer's result was: the same number as on today's top
      const mode = { toleranceCents: t.meta.toleranceCents ?? DEFAULT_EVAL.toleranceCents, scoringMode: t.meta.scoringMode ?? 'shape' }
      this.set({
        busy: null, canReplay: true, lastResult: withScoreChange(this.topEval(take, track, mode), t), resultsView: 'results',
        resultMode: mode,
        viewing: { id: t.id, name: t.name, username: t.username, photo: t.photo, rank, hasVoice: t.hasVoice, mine: t.mine, voicePrivate: t.voicePrivate,
          changed: t.meta.adjusted ? { original: t.meta.adjusted.original, reason: t.meta.adjusted.reason } : null, admin: t.admin },
      })
      await this.enterReview()
      if (!t.hasVoice) {
        this.set({ canReplay: false })
        if (this.snap.caps?.hasGuide) this.setListenSource('original')
      }
    } catch (err) {
      this.set({ busy: null, error: (err as Error).message })
    }
  }

  setResultsView(v: 'results' | 'lyrics') {
    this.set({ resultsView: v })
  }

  seek(t: number) {
    this.engine?.seek(t)
    this.renderOnce()
  }

  /** Scroll the view through the song (pauses playback so the view stays put). */
  scrollBy(dt: number) {
    const e = this.engine
    if (!e || !dt) return
    if (e.playing) {
      this.heardTime() // refresh the ear-lag before pausing
      e.pause()
      this.endTake()
      this.scrollResume = !this.snap.session // it carries on from where you let go (unless you paused it yourself)
    }
    e.seek(e.time() + dt)
    this.renderOnce()
    if (this.scrollResume) {
      clearTimeout(this.scrollTimer)
      this.scrollTimer = setTimeout(() => {
        if (!this.scrollResume) return
        this.scrollResume = false
        void this.engine?.play()
      }, 350)
    }
  }
  private scrollResume = false
  private scrollTimer: ReturnType<typeof setTimeout> | undefined

  /** The phrase you're at, for next / previous: the looped one, or where the playhead is (its lead-in counts). */
  private navPhrase(): number {
    const ph = this.snap.phrases
    if (this.snap.loop) return phraseAt(ph, this.snap.loop.start + 1.01)
    return phraseForNav(ph, this.heardTime())
  }

  seekPhrase(delta: number) {
    const ph = this.snap.phrases
    if (!ph.length) return
    const idx = Math.max(0, Math.min(ph.length - 1, this.navPhrase() + delta))
    if (this.snap.loop) this.loopPhrase(idx)
    this.seek(Math.max(0, ph[idx].start - PHRASE_LEAD_IN))
  }

  restartPhrase() {
    const ph = this.snap.phrases
    if (this.snap.loop) return this.seek(this.snap.loop.start)
    if (!ph.length) return this.seek(0)
    this.seek(Math.max(0, ph[Math.max(0, this.navPhrase())].start - PHRASE_LEAD_IN))
  }

  toggleLoop() {
    if (this.snap.session) return // options are locked during a test
    if (this.snap.loop) {
      if (this.engine) this.engine.loop = null
      this.set({ loop: null })
    } else {
      this.loopPhrase(Math.max(0, phraseAt(this.snap.phrases, this.heardTime())))
    }
  }

  private loopPhrase(idx: number) {
    const p = this.snap.phrases[idx]
    if (!p || !this.engine) return
    const loop = phraseLoop(p.start, p.end, this.engine.duration)
    this.engine.loop = loop
    this.set({ loop })
  }

  async setVariant(speed: number, transpose: number) {
    if (this.embedding) speed = nearestRate(speed) // the video plays at 0.5, 0.75, 1 or 1.25
    const e = this.engine
    if (!e || !this.snap.caps || this.snap.session) return
    this.endTake()
    const label = speed !== this.snap.speed ? `${speed < 1 ? 'slowing down' : speed > 1 ? 'speeding up' : 'back'} to ${speed}×` : `transposing ${transpose > 0 ? '+' : ''}${transpose}`
    this.set({ busy: label, busyProgress: 0, busyDetail: null, error: null })
    try {
      await e.setVariant(speed, transpose)
      this.results.clear()
      this.set({ busy: null, speed: e.speed, transpose: e.semitones })
    } catch (err) {
      if ((err as Error).name !== 'AbortError') this.set({ busy: null, error: (err as Error).message })
    }
  }

  // ---- microphone -----------------------------------------------------------

  private btTipShown = false

  /** Mic off, and the sound straight back to full music quality (see engine.refreshOutput). */
  private micOff() {
    this.mic.stop()
    void this.engine?.refreshOutput()
  }

  async toggleMic() {
    if (this.mic.active) {
      this.endSession()
      this.endTake()
      this.micOff()
      this.set({ mic: 'off', micError: null })
      return
    }
    this.set({ mic: 'starting', micError: null })
    try {
      await this.mic.start(this.ensureEngine().ctx)
      this.set({ mic: 'on' })
      this.startLoop()
      // Still on a Bluetooth headset's mic (the phone has no other one to use): the
      // earphones are in call mode until the mic is off again — every phone does this
      if (isBluetoothMic(this.mic.deviceLabel) && !this.btTipShown) {
        this.btTipShown = true
        this.toast('Bluetooth earphones sound thinner while the mic is on. Wired ones sound best')
      }
    } catch (e) {
      this.set({ mic: 'error', micError: e instanceof MicError ? e.message : (e as Error).message })
    }
  }

  /** Self-test: score the guide vocal as if it were the singer (latency 0). */
  async debugLoopback() {
    const e = this.ensureEngine()
    await this.mic.startFromNode(e.ctx, e.guideOutput())
    this.updateSettings({ latencyMs: 0 })
    this.set({ mic: 'on', micError: null })
    this.startLoop()
  }

  toggleMute() {
    this.mic.muted = !this.mic.muted
    this.set({ muted: this.mic.muted })
  }

  // ---- settings -------------------------------------------------------------

  /** Signed in or out: the theme becomes the singer's own pick, or ocean again. */
  applyAccountTheme() {
    const theme = persist.settings().theme
    if (theme === this.snap.settings.theme) return
    this.set({ settings: { ...this.snap.settings, theme } })
    requestAnimationFrame(() => this.renderer?.refreshTheme())
  }

  /** Settings that came from your account (newer than this browser's). */
  applyCloudSettings(incoming: Partial<Settings>, at: number) {
    const settings = { ...persist.settings(), ...incoming } as Settings
    persist.saveSettings(settings, { at, fromCloud: true })
    const fixed = persist.settings() // re-read: validates / fills anything missing
    this.set({ settings: fixed })
    document.documentElement.dataset.theme = fixed.theme
    document.documentElement.dataset.mode = fixed.mode
    applyTint(fixed.tint, fixed.mode)
    requestAnimationFrame(() => this.renderer?.refreshTheme())
    this.applyVolumes()
    this.set({ lyricsShown: this.inScript(this.snap.lyrics) })
    this.renderOnce()
  }

  /** A song's data from your account (newer than this browser's): lyrics edits, breath marks, scores … */
  applyCloudPrefs(id: string, prefs: SongPrefs) {
    persist.saveSong(id, prefs, { fromCloud: true })
    if (this.baseTrack?.id !== id) return
    this.prefs = prefs
    this.set({ attempts: (prefs.attempts ?? []).filter((a) => a.scores), offsetMs: prefs.offsetMs ?? 0 })
    this.rebuildTrack()
  }

  updateSettings(patch: Partial<Settings>) {
    const settings = { ...this.snap.settings, ...patch }
    persist.saveSettings(settings)
    this.set({ settings })
    if ('lyricsScript' in patch) {
      this.scriptGaveUp.clear()
      this.scriptRetried.clear()
      this.set({ lyricsShown: this.inScript(this.snap.lyrics) })
    }
    if ('theme' in patch || 'mode' in patch || 'tint' in patch) {
      document.documentElement.dataset.theme = settings.theme
      document.documentElement.dataset.mode = settings.mode
      applyTint(settings.tint, settings.mode)
      requestAnimationFrame(() => this.renderer?.refreshTheme())
    }
    this.applyVolumes()
    this.renderOnce()
  }

  private applyVolumes() {
    const s = this.snap.settings
    this.engine?.setVolume('backing', s.backingVolume)
    const listen = this.snap.replay
    const me = this.snap.listenSource === 'me'
    // (in the results the music is Lemody's own copy; before that, the song's own video)
    if (this.pair) {
      this.pair.volume(s.backingVolume)
      this.pair.show(!listen || me)
    } else if (this.embedding) this.embed!.volume(s.backingVolume)
    // Both vocals keep running in sync; switching only crossfades their volumes.
    this.engine?.setVolume('guide', listen ? (me ? 0 : s.guideVolume || 0.8) : s.guideVolume)
    // over a YouTube video (loud, and on phones its level can't be turned down) your voice is lifted, so it stays clear
    const lift = this.pair || this.embedding ? 1.6 : 1
    this.engine?.setVolume('voice', listen && me ? s.voiceVolume * this.snap.voiceFx.volume * lift : 0)
  }

  // ---- disco lights ----------------------------------------------------------------------

  /** How long after the player makes a sound you hear it (speakers, Bluetooth), seconds. */
  get speakerDelay(): number {
    return Math.min(0.4, Math.max(0, this.engine?.outputLatency ?? 0))
  }

  private beatsFound = new WeakMap<AudioBuffer, Float32Array>()
  /** The song's beats as found in its own audio (null until the whole song is in). */
  private songBeats(): { beats: Float32Array; scale: number } | null {
    const e = this.engine
    const m = e?.musicBuffer()
    const tempo = this.snap.track?.tempo
    if (!e || !m?.done || !tempo || !e.duration) return null
    let beats = this.beatsFound.get(m.buffer)
    if (!beats) {
      this.beatsFound.set(m.buffer, (beats = new Float32Array(0))) // being worked out
      setTimeout(() => this.beatsFound.set(m.buffer, trackBeats(m.buffer.getChannelData(0), m.buffer.sampleRate, (tempo * e.duration) / m.buffer.duration)), 30)
    }
    return beats.length > 8 ? { beats, scale: m.buffer.duration / e.duration } : null
  }

  /** What the disco lights need each frame: the beat's strength and the singer's note. */
  discoFrame(): { bands: { sub: number; bass: number; mid: number; high: number; level: number; vocal: number }; midi: number | null; playing: boolean; beatIndex: number | null; barStart: boolean } {
    const e = this.engine
    // what is coming out of the speaker as this frame is drawn — not the singer's sync
    // setting, which also holds the microphone's delay and would make the lights late
    const t = e ? Math.max(0, e.playing ? e.songTimeAtCtx(e.ctx.currentTime) + (0.016 - this.speakerDelay) * e.speed : this.heardTime()) : 0
    const notes = this.snap.track?.notes ?? []
    const i = noteAt(notes, t)
    const bands = e?.bands() ?? { sub: 0, bass: 0, mid: 0, high: 0, level: 0 }
    // the beats found in the song's audio; until then, the grid saved with the song
    const tr = this.snap.track
    const beatLen = tr?.tempo ? 60 / tr.tempo : 0
    const found = this.songBeats()
    const k = found
      ? beatAt(found.beats, t * found.scale) - Math.max(0, beatAt(found.beats, ((tr!.firstBeat ?? 0) + beatLen / 2) * found.scale)) // beat one stays beat one
      : beatLen ? Math.floor((t - (tr!.firstBeat ?? 0)) / beatLen) : null
    const per = tr?.beatsPerBar ?? 4
    return {
      bands: { ...bands, vocal: i >= 0 ? this.vocalRank(notes, i) : 0 }, midi: i >= 0 ? notes[i].midiPitch : null, playing: !!e?.playing,
      beatIndex: k, barStart: k !== null && ((k % per) + per) % per === 0,
    }
  }

  private loudRanks: { notes: ReferenceNote[]; sorted: number[] } | null = null
  /** How loud the singer sings this note against all their notes in the song, 0..1 (a percentile). */
  private vocalRank(notes: ReferenceNote[], i: number): number {
    if (this.loudRanks?.notes !== notes) {
      this.loudRanks = { notes, sorted: notes.map((n) => n.loudness).filter((x): x is number => typeof x === 'number').sort((a, b) => a - b) }
    }
    const { sorted } = this.loudRanks
    const l = notes[i].loudness
    if (typeof l !== 'number' || !sorted.length) return 0.5
    let lo = 0, hi = sorted.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (sorted[mid] < l) lo = mid + 1
      else hi = mid
    }
    return lo / sorted.length
  }

  // ---- voice effects (results screen) ---------------------------------------------------

  private fx: Worker | null = null
  private fxId = 0
  private fxRendered = { pitch: 0, tune: 0 }

  private fxWorker(): Worker {
    if (!this.fx) {
      this.fx = new Worker(new URL('../audio/voiceFx.worker.ts', import.meta.url), { type: 'module' })
      this.fx.onmessage = (ev: MessageEvent<FxOut>) => {
        const e = this.engine
        const take = this.lastTake
        if (ev.data.id !== this.fxId || !e || !take || !this.snap.replay) return
        const buf = e.ctx.createBuffer(1, ev.data.samples.length, take.sampleRate)
        buf.copyToChannel(ev.data.samples as Float32Array<ArrayBuffer>, 0)
        e.replaceVoiceBuffer(buf)
        this.set({ voiceFxBusy: false })
      }
    }
    return this.fx
  }

  /** Change an effect: echo / reverb / tone / volume are heard at once; pitch and tune re-render the take. */
  setVoiceFx(patch: Partial<VoiceFx>) {
    const fx = { ...this.snap.voiceFx, ...patch }
    this.set({ voiceFx: fx })
    this.engine?.voiceChain.set(fx)
    this.applyVolumes()
    if (fx.pitch !== this.fxRendered.pitch || fx.tune !== this.fxRendered.tune) this.renderVoiceFx()
  }

  resetVoiceFx() {
    this.setVoiceFx(NO_FX)
  }

  private unmatched: Partial<VoiceFx> | null = null

  /**
   * One tap: your take gets studio polish and a reverb measured from the original singer's
   * voice over the same part, so the two sound alike. Tap again: your effects as before.
   */
  toggleStudioSound() {
    const fx = this.snap.voiceFx
    if (fx.polish > 0) {
      this.setVoiceFx(this.unmatched ?? { polish: 0, reverb: 0, echo: 0, room: NO_FX.room })
      this.unmatched = null
      return
    }
    const take = this.lastTake
    const v = take ? this.engine?.vocalSamples(take.from, take.to) : null
    this.unmatched = { polish: fx.polish, reverb: fx.reverb, echo: fx.echo, room: fx.room }
    this.setVoiceFx({ polish: 1, ...studioSound(v?.samples ?? null, v?.sampleRate ?? 48000) })
    this.setListenSource('me')
  }

  private renderVoiceFx() {
    const take = this.lastTake
    const track = this.snap.track
    const fx = this.snap.voiceFx
    if (!take || !track || !this.snap.replay) return
    this.fxRendered = { pitch: fx.pitch, tune: fx.tune }
    const id = ++this.fxId
    const secs = take.samples.length / take.sampleRate
    const curve = shiftCurve(take.frames, track.notes, {
      start: take.start,
      end: take.start + secs * take.speed,
      pitch: fx.pitch,
      tune: fx.tune,
      keyOffset: this.snap.lastResult?.keyOffset ?? null,
      transpose: this.evalSettings().transpose,
    })
    this.set({ voiceFxBusy: true })
    // one curve value per 10 ms of song time = 10 ms ÷ speed of recording
    this.fxWorker().postMessage({ type: 'render', id, semitones: curve, step: STEP / take.speed } satisfies FxIn, [curve.buffer])
  }

  setReviewAspect(a: ReviewAspect) {
    this.set({ reviewAspect: a })
    this.renderOnce()
  }

  /** Per-note "how wrong" for the results screen (cached; recomputed only when inputs change). */
  private review(): Map<number, NoteReview> | undefined {
    const r = this.snap.lastResult
    const t = this.snap.track
    if (!r || !t || this.snap.session) return undefined
    const st = this.snap.settings
    const key = [r, t, this.snap.reviewAspect, st.toleranceCents, st.scoringMode]
    if (this.reviewCache && this.reviewCache.key.every((k, i) => k === key[i])) return this.reviewCache.map
    const list = reviewNotes(r, t.notes, this.snap.reviewAspect, st.toleranceCents, st.scoringMode === 'exact')
    const map = new Map(list.map((n) => [n.noteIndex, n]))
    this.reviewCache = { key, map }
    return map
  }

  dismissResult() {
    this.leaveReview()
  }
  clearError() {
    this.set({ error: null, micError: null })
  }

  private evalSettings(): EvalSettings {
    const st = this.snap.settings
    return {
      toleranceCents: st.toleranceCents,
      transpose: this.snap.transpose,
      minNoteConfidence: 0.5,
      exactEnabled: st.scoringMode === 'exact',
      weights: st.weights,
    }
  }

  // ---- takes & scoring -------------------------------------------------------

  private startTake(at: number) {
    this.segFrom = at
    if (this.snap.session && this.sessionTake && this.takeFrom === null) return this.spliceTake(at)
    this.takeFrom = at
    this.frames = []
    this.results.clear()
    this.voicedLevels = []
    this.unvoicedLevels = []
    this.levelBase = null
    this.live.keyOffset = null
    this.recChunks = []
    this.recStart = null
    this.recLen = 0
    // Only a test records and scores; practice just shows your line.
    this.mic.setRecording(this.snap.session)
    if (this.snap.session) this.sessionTake = true
    const notes = this.snap.track?.notes ?? []
    this.nextScore = notes.findIndex((n) => n.startTime >= at)
    if (this.nextScore < 0) this.nextScore = notes.length
  }

  /**
   * A test carries on after a seek: everything sung before `at` stays exactly as it was
   * (pitch line, note colours, recording); only what was sung from `at` onwards is dropped,
   * to be sung again. Seeking forward keeps everything and leaves the skipped part unsung.
   */
  private spliceTake(at: number) {
    const old = this.frames
    const cut = old.findIndex((f) => f.t >= at)
    const kept = cut < 0 ? old : old.slice(0, cut)
    this.ghost = cut < 0 ? [] : old.slice(cut) // the part being replaced, shown faintly
    this.frames = kept
    this.takeFrom = kept.length ? Math.min(kept[0].t, at) : at
    const notes = this.snap.track?.notes ?? []
    for (const [i] of this.results) if (!notes[i] || notes[i].endTime > at) this.results.delete(i)
    // The recording: keep the samples before `at` (sample N is song time recStart + N/sr·speed).
    const sr = this.mic.sampleRate
    const keep = this.recStart === null ? 0 : Math.round(((at - this.recStart) / this.snap.speed) * sr)
    if (keep <= 0 || !this.recChunks.length) {
      this.recChunks = []
      this.recStart = null
      this.recLen = 0
    } else {
      const all = this.recChunks.length === 1 ? this.recChunks[0] : concatChunks(this.recChunks)
      const part = all.slice(0, Math.min(keep, all.length))
      this.recChunks = [part]
      this.recLen = part.length
    }
    this.mic.setRecording(true)
    this.nextScore = notes.findIndex((n) => n.startTime >= at)
    if (this.nextScore < 0) this.nextScore = notes.length
  }

  private endTake() {
    if (this.takeFrom === null) return
    const track = this.snap.track
    const from = this.takeFrom
    const to = this.frames.length ? this.frames[this.frames.length - 1].t : from
    this.takeFrom = null
    this.ghost = this.frames
    this.mic.setRecording(false)
    if (!this.snap.session) return // practice: nothing is scored or kept
    this.sessionEval = null // scored afresh below, from the whole take as it now stands
    if (track && to - from >= 1 && this.recStart !== null && this.recChunks.length) {
      const samples = concatChunks(this.recChunks)
      this.lastTake = {
        samples, sampleRate: this.mic.sampleRate, start: this.recStart, speed: this.snap.speed, transpose: this.snap.transpose,
        from, to, frames: this.frames,
      }
      // still in a test (a seek): keep the recording so singing on splices into it
      this.recChunks = [samples]
      this.set({ canReplay: true })
    }
    if (!track || to - from < 1) return
    const ev = evaluate(track.notes, this.frames, from, to, this.evalSettings(), track.harmony, track.contour)
    if (ev.notesTotal < 2) return
    const scores = { ...Object.fromEntries(Object.entries(ev.metrics).map(([k, m]) => [k, m.score])), overall: ev.overall.score } as Attempt['scores']
    const attempt: Attempt = {
      id: Date.now().toString(36),
      at: Date.now(),
      phrase: this.snap.loop ? phraseAt(this.snap.phrases, this.snap.loop.start + 1.01) : null,
      scores,
      keyOffset: ev.keyOffset,
    }
    const attempts = [...this.snap.attempts, attempt].slice(-200)
    this.savePrefs({ attempts })
    this.live.lastPass = ev.overall.score ?? ev.metrics.shape.score
    if (this.snap.session) {
      this.sessionEval = ev
      this.set({ attempts })
    } else this.set({ attempts, lastResult: this.engine?.playing ? this.snap.lastResult : ev })
  }

  clearAttempts() {
    this.savePrefs({ attempts: [] })
    this.set({ attempts: [] })
    this.toast('History cleared')
  }

  // ---- frame loop -----------------------------------------------------------

  private startLoop() {
    if (this.raf) return
    const loop = () => {
      this.raf = requestAnimationFrame(loop)
      this.frame()
    }
    this.raf = requestAnimationFrame(loop)
    // rAF stops in background tabs; keep looping/scoring alive there.
    this.timer = setInterval(() => document.hidden && this.frame(), 100)
    // While a song is open and visible, tell the analyzer someone is practising (it holds background work).
    this.heartbeat = setInterval(() => {
      if (this.analyzerId && !document.hidden) void analyzer.activity()
    }, 60_000)
  }

  /** Every analysed mic hop (~94/s) arrives here straight from the worker. */
  private onMicReading(r: MicReading) {
    this.live.level = r.level
    this.live.midi = r.midi
    const db = 20 * Math.log10(Math.max(r.level, 1e-6))
    if (r.midi !== null) {
      this.levelEma = this.levelEma === null ? db : this.levelEma * 0.85 + db * 0.15
    } else this.levelEma = null
    const e = this.engine
    if (!e?.playing || this.snap.replay) return
    if (this.takeFrom === null) this.startTake(this.heardTime())
    const t = e.songTimeAtCtx(r.ctxTime) - this.latencySec * e.speed
    const last = this.frames[this.frames.length - 1]
    // Drop readings still in flight from before a seek.
    if (t < this.segFrom! - 0.25 || (last && t <= last.t)) return
    this.frames.push({ t, midi: r.midi, clarity: r.clarity, level: db })
    const bucket = r.midi !== null ? this.voicedLevels : this.unvoicedLevels
    bucket.push(db)
    if (bucket.length > 600) bucket.splice(0, bucket.length - 600)
  }

  private onMicChunk(samples: Float32Array, endFrame: number) {
    const e = this.engine
    if (!e?.playing || this.snap.replay || this.takeFrom === null) return
    const sr = this.mic.sampleRate
    const songT = e.songTimeAtCtx((endFrame - samples.length) / sr) - this.latencySec * e.speed
    if (this.recStart === null) {
      this.recStart = songT
      this.recLen = 0
    }
    // Keep the recording locked to the song timeline: after a pause/resume (or a
    // dropped chunk) pad with silence or trim overlap so sample N is always song
    // time recStart + N/sr·speed.
    const target = Math.round(((songT - this.recStart) / e.speed) * sr)
    if (target > this.recLen + 256) {
      // a seek forward in a test leaves the skipped part silent, so the whole gap is padded
      const gap = Math.min(target - this.recLen, Math.max(0, Studio.MAX_REC_SEC * sr - this.recLen))
      if (!gap) return
      this.recChunks.push(new Float32Array(gap))
      this.recLen += gap
    } else if (target < this.recLen - 256) {
      const skip = this.recLen - target
      if (skip >= samples.length) return
      samples = samples.subarray(skip)
    }
    if (this.recLen < Studio.MAX_REC_SEC * sr) {
      this.recChunks.push(samples)
      this.recLen += samples.length
    }
  }

  /** Swap between your voice and the original singer instantly, without pausing. */
  setListenSource(src: 'me' | 'original') {
    if (!this.snap.replay || src === this.snap.listenSource) return
    if (src === 'original' && !this.snap.caps?.hasGuide) return
    const v = this.snap.viewing
    if (src === 'me' && v && !v.hasVoice) {
      this.toast(`${v.name} kept their voice private`) // a take from today's top, shared without the voice
      return
    }
    this.set({ listenSource: src })
    this.applyVolumes()
  }

  toggleListenSource() {
    this.setListenSource(this.snap.listenSource === 'me' ? 'original' : 'me')
  }

  exitReplay() {
    if (!this.snap.replay) return
    this.engine?.setVoice(null)
    this.set({ replay: false })
    this.applyVolumes()
  }

  /** Paint the graph right now (its canvas was just resized, which empties it). */
  redraw() {
    this.renderer?.draw(this.view())
  }

  private renderOnce() {
    this.viewDirty = true
    requestAnimationFrame(() => this.renderer?.draw(this.view()))
  }

  /**
   * The key offset the graph uses, gliding to the estimate (~⅓ s) instead of
   * jumping: when it first appears or changes, your line slides into place.
   */
  private shownKeyOffset: number | null = null
  private lastGlide = 0

  // ---- voice coach: during a test, say what's wrong with what the mic hears ---------

  private coach = new CoachState()
  private lastCoach = 0

  private coachVoice(now: number) {
    const t = performance.now()
    if (t - this.lastCoach < 500) return
    this.lastCoach = t
    const testing = !!this.engine?.playing && this.mic.active && !this.snap.replay // in practice too: the sound is as much the trouble there
    let shown: VoiceIssue | null = null
    if (testing && this.snap.track) {
      const issue = this.snap.muted
        ? 'muted'
        : voiceIssue({ frames: this.frames, notes: this.snap.track.notes, now, floorDb: this.unvoicedLevels.length >= 20 ? this.levelFloor : null })
      shown = this.coach.update(issue, t / 1000)
    } else this.coach.reset()
    if (shown !== this.snap.voiceIssue) this.set({ voiceIssue: shown })
    if (!testing && this.snap.delayHint) this.set({ delayHint: null })
  }

  private glideKeyOffset() {
    const target = this.live.keyOffset
    const t = performance.now()
    const dt = Math.min(0.1, (t - (this.lastGlide || t)) / 1000)
    this.lastGlide = t
    if (target === null) {
      this.shownKeyOffset = null
      return
    }
    const from = this.shownKeyOffset ?? 0 // before the first estimate the line was drawn as sung
    const next = from + (target - from) * (1 - Math.exp(-dt / 0.12))
    this.shownKeyOffset = Math.abs(target - next) < 0.01 ? target : next
  }

  private frame() {
    const e = this.engine
    const track = this.snap.track
    e?.tick()
    this.glideKeyOffset()
    const now = this.heardTime()
    const transpose = this.snap.transpose
    this.coachVoice(now)

    let userMidi = this.mic.active ? this.live.midi : null
    if (this.snap.replay && this.lastTake) {
      const fr = this.lastTake.frames
      let lo = 0, hi = fr.length
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (fr[mid].t < now) lo = mid + 1
        else hi = mid
      }
      userMidi = fr[lo] && fr[lo].t - now < 0.05 ? fr[lo].midi : null
      this.live.midi = userMidi
    }
    if (!this.mic.active && !this.snap.replay) {
      this.live.midi = null
      this.live.level = 0
    }

    // Live guidance against the note under the playhead
    const exact = this.snap.settings.scoringMode === 'exact'
    let target: number | null = null
    let refRel: number | null = null
    if (track) {
      const i = noteAt(track.notes, now)
      if (i >= 0 && track.notes[i].sung && track.notes[i].confidence >= 0.5) {
        target = track.notes[i].midiPitch + transpose
        const l = track.notes[i].loudness
        refRel = l === undefined ? null : l - this.refLoudMedian
      }
    }
    this.updateLevelStats()
    const levelReliable = this.levelBase !== null && this.voicedLevels.length >= 60 && this.levelBase - this.levelFloor >= 10
    const g = liveGuidance({
      userMidi,
      targetMidi: target,
      // against the song's own key, as the line is drawn: high reads high (scoring still forgives a key)
      keyOffset: null,
      octave: this.renderer?.usualOctave ?? 0,
      exact,
      tolerance: this.snap.settings.toleranceCents,
      prevPitch: this.live.guidance.pitch,
      userLevelRel: this.levelEma !== null && this.levelBase !== null ? this.levelEma - this.levelBase : null,
      refLevelRel: refRel,
      levelReliable,
    })
    this.live.guidance = this.mic.active || this.snap.replay ? { ...g, dynamics: this.snap.replay ? null : g.dynamics } : { pitch: null, cents: null, dynamics: null }
    this.live.exact = exact
    if (!this.mic.active && !this.snap.replay) this.live.state = 'idle'
    else if (userMidi === null) this.live.state = 'no-voice'
    else if (target === null) this.live.state = 'listening'
    else if (g.pitch === null) this.live.state = 'octave'
    else this.live.state = g.pitch === 'on' ? 'on-pitch' : g.pitch === 'lower' ? 'sharp' : 'flat'
    this.live.cents = this.mic.active ? g.cents : null
    // Harmony clash, only when the chord data is reliable and the clash is sustained.
    const chord = track && userMidi !== null && target !== null ? chordAt(track.harmony, now) : null
    this.clashFrames = chord && clashesWith(userMidi!, target!, chord) ? this.clashFrames + 1 : 0
    this.live.clash = this.clashFrames >= 15
    this.live.target = target
    this.live.time = now
    this.live.duration = e?.duration ?? 0

    // Re-evaluate the recent past whenever a note finishes (current take only):
    // colours finished notes, refreshes the singer's key offset and onsets.
    if (track && this.takeFrom !== null) {
      let finished = false
      while (this.nextScore < track.notes.length && track.notes[this.nextScore].endTime < now - 0.05) {
        this.nextScore++
        finished = true
      }
      if (finished && performance.now() - this.lastLiveEval > (COARSE ? 260 : 120)) {
        this.lastLiveEval = performance.now()
        this.liveEvaluate(track, now, exact)
      }
    }

    // Lyrics / phrase position — only touches React when it changes
    if (track) {
      const li = lyricLineAt(this.snap.lyrics, now)
      let wi = -1
      const words = li >= 0 ? this.snap.lyrics[li].words : undefined
      if (words) for (let k = 0; k < words.length; k++) if (words[k].start <= now + 0.05) wi = k
      const ph = phraseAt(this.snap.phrases, now)
      if (li !== this.snap.lyricPos.line || wi !== this.snap.lyricPos.word || ph !== this.snap.phrase) {
        this.set({ lyricPos: { line: li, word: wi }, phrase: ph })
      }
    }

    // Paused with nothing changing: skip the redraw (saves the CPU / GPU a full canvas paint every frame).
    const v = this.view()
    const sizes = `${v.frames.length}|${v.ghost.length}|${v.results.size}`
    if (this.renderer && (this.renderer.stale || this.viewDirty || sizes !== this.lastSizes || viewChanged(this.lastView, v))) {
      this.renderer.draw(v)
      this.lastView = v
      this.lastSizes = sizes
      this.viewDirty = false
    }

    const ts = performance.now()
    if (ts - this.lastLiveEmit > 50) {
      this.lastLiveEmit = ts
      this.live.label = this.mic.active ? '' : 'mic off'
      this.liveListeners.forEach((l) => l(this.live))
    }
  }

  /** Two 400-value sorts: run them a few times a second, not every frame. */
  private updateLevelStats() {
    const t = performance.now()
    if (t - this.lastLevelStats < 250) return
    this.lastLevelStats = t
    if (this.voicedLevels.length >= 20) this.levelBase = median(this.voicedLevels.slice(-400))
    if (this.unvoicedLevels.length >= 20) {
      const u = [...this.unvoicedLevels.slice(-400)].sort((a, b) => a - b)
      this.levelFloor = u[Math.floor(u.length * 0.2)]
    }
  }

  // ---- delay: found while singing, fixed with one tap ---------------------------------------

  /** One lag check (every ~2.5 s) while singing: is there a steady, big delay between you and the music? */
  private watchDelay(ev: Evaluation, now: number) {
    if (this.snap.replay || !this.mic.active) return
    const ms = ev.timeOffsetMs
    const enough = this.takeFrom !== null && now - this.takeFrom >= 14 && ev.notesSung >= 10
    if (!enough || ms === 0) {
      this.lagSeen = []
      return this.dropHint()
    }
    this.lagSeen.push(ms)
    if (this.lagSeen.length > 8) this.lagSeen.shift()
    const med = steadyDelay(this.lagSeen)
    if (med === null) return this.dropHint()
    if (!this.snap.delayHint) this.hintSince = performance.now()
    if (this.snap.delayHint?.ms !== med) this.set({ delayHint: { ms: med } })
    // offered for a good while and still not taken: do it (the singer can undo it)
    if ((performance.now() - this.hintSince) / 1000 >= DELAY_AUTO_AFTER && now - (this.takeFrom ?? now) >= 36) this.fixDelayNow(true)
  }

  private dropHint() {
    if (this.snap.delayHint) this.set({ delayHint: null })
  }

  /**
   * Move the headphone delay by `wallMs` while the song plays: everything recorded so far moves
   * with it, so the line and the recording carry on as if it had been right from the start.
   * Returns what was really moved (the setting stops at 0 and 500 ms).
   */
  private shiftDelay(wallMs: number): number {
    const e = this.engine
    if (!e) return 0
    const was = this.latencySec
    this.setHeadphoneDelay(was * 1000 + wallMs)
    const moved = this.latencySec - was
    if (!moved) return 0
    const dt = moved * e.speed // song time, like the frames
    for (const f of this.frames) f.t -= dt
    if (this.takeFrom !== null) this.takeFrom -= dt
    if (this.segFrom !== null) this.segFrom -= dt
    if (this.recStart !== null) this.recStart -= dt
    this.lagSeen = []
    this.lastLag = 0
    this.lastLagAt = performance.now()
    this.reviewCache = null
    this.viewDirty = true
    return Math.round(moved * 1000)
  }

  /** The offered fix: line your voice up with the music, without stopping the song. */
  fixDelayNow(auto = false) {
    const hint = this.snap.delayHint
    const e = this.engine
    if (!hint || !e) return
    const before = this.snap.settings.latencyMs
    const moved = this.shiftDelay(hint.ms / e.speed)
    if (!moved) {
      this.set({ delayHint: null })
      return
    }
    if (this.snap.session) this.liveFix = { ms: moved + (this.liveFix?.ms ?? 0), before: this.liveFix ? this.liveFix.before : before }
    this.set({ delayHint: null, delayDone: { ms: moved, auto, id: Date.now() } })
    if (this.snap.session) this.set({ autoSync: this.liveFix })
    // the notes just heard are scored again with the new alignment
    const track = this.snap.track
    if (track && this.takeFrom !== null) {
      this.lastLiveEval = 0
      this.liveEvaluate(track, this.heardTime(), this.snap.settings.scoringMode === 'exact')
    }
    const id = this.snap.delayDone?.id
    setTimeout(() => this.snap.delayDone?.id === id && this.set({ delayDone: null }), 7000)
  }

  /** Take back a delay fix made while singing. */
  undoDelayFix() {
    const d = this.snap.delayDone
    if (!d) return
    this.shiftDelay(-d.ms)
    if (this.liveFix) {
      const ms = this.liveFix.ms - d.ms
      this.liveFix = ms === 0 ? null : { ms, before: this.liveFix.before }
      this.set({ autoSync: this.liveFix })
    }
    this.set({ delayDone: null })
  }

  /**
   * On the results: move your voice earlier (−) or later (+) against the music by `ms`, in sync
   * with what the take sounds like; the score follows. Fixing the delay found in the take is
   * one call of this with that delay.
   */
  nudgeResultDelay(ms: number) {
    const a = this.snap.autoSync
    const before = a ? a.before : this.snap.settings.latencyMs
    const was = this.latencySec
    this.applySyncFix(ms, true)
    const moved = Math.round((this.latencySec - was) * 1000)
    if (!moved) return
    const total = (a?.ms ?? 0) + moved
    this.set({ autoSync: total === 0 ? null : { ms: total, before } })
  }

  private liveEvaluate(track: ReferenceTrack, now: number, exact: boolean) {
    const from = Math.max(this.takeFrom!, now - (COARSE ? 16 : 30))
    // the lag between your line and the music is searched for every few seconds, not at every
    // note: that search is most of the work, and it hardly changes from one note to the next
    const t = performance.now()
    const search = t - this.lastLagAt >= 2500
    const ev = evaluate(track.notes, this.frames, from, now, this.evalSettings(), track.harmony, track.contour, search ? undefined : this.lastLag)
    if (search) {
      this.lastLagAt = t
      this.lastLag = ev.timeOffsetMs / 1000
      this.watchDelay(ev, now)
    }
    if (ev.keyOffset !== null) this.live.keyOffset = ev.keyOffset
    const tol = this.snap.settings.toleranceCents
    for (const n of ev.notes) {
      const c = exact ? n.absCents : n.relCents
      let status: NoteResult['status'] = 'missed'
      if (n.sung && c !== null) {
        if (exact && Math.abs(c) > 600) status = 'octave'
        else status = Math.abs(c) <= tol ? 'hit' : c > 0 ? 'sharp' : 'flat'
      } else if (n.coverage >= 0.25) continue // partly sung: leave uncoloured rather than guess
      this.results.set(n.noteIndex, {
        noteIndex: n.noteIndex,
        status,
        cents: c,
        coverage: n.coverage,
        onPitchRatio: 0,
        onsetDelta: n.onsetMs === null ? null : n.onsetMs / 1000,
      })
    }
  }

  private view(): GraphView {
    const s = this.snap.settings
    const t = this.snap.track
    return {
      time: this.heardTime(),
      duration: this.engine?.duration ?? 0,
      notes: t?.notes ?? [],
      transpose: this.snap.transpose,
      contour: t?.contour,
      voiceSpans: t?.voiceSpans,
      focus: this.snap.focus,
      review: this.review(),
      frames: this.snap.replay && this.lastTake ? this.lastTake.frames : this.frames,
      ghost: this.snap.replay ? [] : this.ghost,
      results: this.results,
      breaths: s.showBreaths ? this.snap.breaths : [],
      loop: this.snap.loop,
      tempo: t?.tempo,
      firstBeat: t?.firstBeat,
      beatsPerBar: t?.beatsPerBar ?? 4,
      pxPerSec: s.pxPerSec,
      semitoneSpan: s.semitoneSpan,
      showGrid: s.showGrid,
      bare: this.videoActive,
      backdrop: this.backdrop,
      showNoteNames: s.showNoteNames,
      melodyView: s.melodyView,
      lineDetail: s.lineDetail,
      tolerance: s.toleranceCents,
      live: { midi: this.live.midi, target: this.live.target, state: this.live.state, cents: this.live.cents },
      layers: s.layers,
      exact: s.scoringMode === 'exact',
      keyOffset: this.shownKeyOffset,
      phrases: this.snap.phrases,
      refLoudness: t?.loudness,
      refLoudMedian: this.refLoudMedian,
      levelBase: this.levelBase,
    }
  }

  noteName(midi: number | null) {
    return midi === null ? '—' : midiToNoteName(midi)
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    clearInterval(this.timer)
    clearInterval(this.heartbeat)
    this.raf = 0
    this.mic.stop()
    this.engine?.dispose()
    this.engine = null
  }
}

export const studio = new Studio()
if (import.meta.env.DEV && typeof window !== "undefined") (window as unknown as { lemo: Studio }).lemo = studio

/** Did anything the graph draws change? (fields compared by identity) */
function viewChanged(a: GraphView | null, b: GraphView): boolean {
  if (!a) return true
  for (const k of Object.keys(b) as (keyof GraphView)[]) {
    if (a[k] === b[k]) continue
    if (k === 'live') {
      const x = a.live, y = b.live
      if (x.midi !== y.midi || x.target !== y.target || x.state !== y.state || x.cents !== y.cents) return true
      continue
    }
    return true
  }
  return false
}


/**
 * Which song automatically found lyrics belong to, and how they were picked; they're
 * looked up again if this changes. v2: checked against the singing; v3: + YouTube's own captions.
 */
function lyricsKey(t: { title: string; artist?: string | null }): string {
  return `v3 · ${t.title} · ${t.artist ?? ''}`
}

function concatChunks(chunks: Float32Array[]): Float32Array {
  const out = new Float32Array(chunks.reduce((a, c) => a + c.length, 0))
  let o = 0
  for (const c of chunks) {
    out.set(c, o)
    o += c.length
  }
  return out
}


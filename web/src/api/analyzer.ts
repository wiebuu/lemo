// Client for the local Python analyzer (proxied at /api by Vite).

import type { ReferenceTrack } from '../lib/types'
import { adminQuery } from '../lib/adminView'
import { rememberPreviewTimes } from '../lib/previewVideo'

/** A pasted link: exactly this song in Lemody (song), and songs with the same name (similar). */
export interface LinkSong { id: string; title: string; artist?: string | null }
export interface LinkMatch { song: LinkSong | null; similar?: LinkSong[] }

export interface AnalyzerHealth {
  ok: boolean
  youtube: boolean
  youtubeReason?: string
  separation: boolean
  melody: string
  rubberband: boolean
  ffmpeg: boolean
  device: string
  storage?: { featuredMb: number; cachedMb: number; cacheLimitMb: number; freeMb: number; usedMb?: number; limitMb?: number; full?: boolean }
  /** a new song takes about analysisRate × its length + analysisFixedSec here (learned) */
  analysisRate?: number
  analysisFixedSec?: number
  /** songs in the server's queue, and roughly how long until a new one would start */
  queue?: { songs: number; waitSec: number }
}

export interface LyricsCandidate {
  source: string
  match: string | null
  duration: number | null
  synced: string | null
  plain: string | null
  script: 'latin' | 'deva' | 'urdu' | 'none'
  /** how well its timing fits the singing (0..1); set when the song was checked */
  fit?: number | null
  /** its timing fits this recording */
  fits?: boolean
  /** the words of a version whose timing didn't fit, to be timed to the singer */
  retimed?: boolean
}

export interface LyricsResult extends Omit<LyricsCandidate, 'source' | 'script'> {
  source: string | null
  script?: LyricsCandidate['script']
  candidates: LyricsCandidate[]
  failedSources: string[]
  /** the best version already timed to the singer (prepared ahead of time on the server) */
  /** when the server found / was given these lyrics (seconds) */
  preparedAt?: number
  timed?: { start: number | null; end: number | null; text: string; words?: { start: number; end: number; text: string }[] | null }[]
}

/** A song you asked Lemody to add, still on its way. */
export interface SongRequest {
  songId: string
  title: string | null
  artist: string | null
  requestedAt: number
}

export interface FeaturedItem {
  id: string | null
  title: string
  artist?: string
  lang?: string
  /** featured section: garhwali | hindi | english */
  group?: string
  duration: number | null
  ready: boolean
  stage: JobStage | 'waiting' | null
  progress: number
}

/** A stored song anyone can open straight away (it was analysed once, for everyone). */
export interface CatalogItem {
  id: string
  title: string
  artist?: string | null
  duration?: number | null
  lang?: string | null
  featured?: boolean
  preview?: boolean
  /** results people got on it */
  plays?: number
  /** tests started on it in Lemody ("most sung") */
  sung?: number
  /** its YouTube views, from the weekly snapshot (null: not read yet) */
  views?: number | null
  /** when it was added (seconds) */
  addedAt?: number | null
  /** the original singer's [low, high, middle] notes (MIDI), for songs for your voice */
  range?: [number, number, number] | null
  /** where the song's best 10 seconds start (the chorus), for the preview */
  previewAt?: number | null
  /** listed but not analysed yet: opening it asks for it (the song is made ready in the background) */
  light?: boolean
  /** unlicensed | user-upload | public-domain | cc0 | cc-by | cc-by-sa | original | licensed */
  licence?: string
}

export type JobStage = 'queued' | 'fetching' | 'preprocessing' | 'separating' | 'melody' | 'finishing' | 'done' | 'failed' | 'cancelled'

export interface JobStatus {
  id: string
  stage: JobStage
  progress: number
  message: string
  error?: string
  title?: string
  /** the song's length once known (s) */
  duration?: number | null
  /** estimated seconds left (for a queued song: including the ones ahead) */
  eta?: number | null
  /** songs being prepared before this one */
  ahead?: number
}

/** An analyzer error: `code` names a known case (e.g. "storage_full"), `info` carries its details. */
export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly info?: Record<string, unknown>
  constructor(message: string, status: number, code?: string, info?: Record<string, unknown>) {
    super(message)
    this.status = status
    this.code = code
    this.info = info
  }
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`
    let code: string | undefined
    let info: Record<string, unknown> | undefined
    try {
      const d = (await res.json()).detail
      if (d && typeof d === 'object') {
        msg = d.message ?? msg
        code = d.code
        info = d
      } else if (d) msg = d
    } catch {
      /* not json */
    }
    throw new ApiError(msg, res.status, code, info)
  }
  return res.json() as Promise<T>
}

/** The "coming soon" page: songs people asked for, and the ones added this week. */
export interface RequestBoard {
  pending: { songId: string; url: string; title: string | null; artist: string | null; people: number; firstAt: number; names: string[]; usernames?: (string | null)[]; mine: boolean }[]
  added: { songId: string; target: string | null; title: string | null; artist: string | null; people: number; doneAt: number; names: string[]; usernames?: (string | null)[]; helper: string | null; helperUsername?: string | null }[]
}

/** One place in today's top: a singer's best take of one song today. */
export interface TopEntry {
  id: string
  rank: number
  name: string
  photo: string | null
  /** their profile is /u/<username> (none for a guest) */
  username?: string | null
  songId: string
  title: string | null
  artist: string | null
  score: number
  seconds: number
  at: number
  mine: boolean
  /** you can play their voice: shared with everyone, or your own kept private */
  hasVoice: boolean
  /** the singer kept their voice for themselves */
  voicePrivate?: boolean
  /** the difficulty it was sung (and scored) at */
  toleranceCents: number | null
  /** the board it's on: easy 100, normal 50, strict 25 (its rank is its place there) */
  level?: number
  /** the parts of the score the board shows (0–1) */
  scores?: { shape?: number; harmony?: number; rhythm?: number; tone?: number }
  scoringMode: 'shape' | 'exact' | null
  /** Lemody changed this take's score */
  adjusted?: boolean
}

export interface TopBoard {
  day: string
  resetsAt: number
  minSeconds: number
  entries: TopEntry[]
}

/** A take from today's top, with what it takes to show its full result. */
export interface ScoreChange {
  original: number
  at: number
  reason?: string
  /** the parts of the score Lemody changed (the others are as the pitch line gives them) */
  parts?: string[]
}

/** News from Lemody itself for you (e.g. your score on today's top was changed, and why). */
export interface Notice {
  id: number
  at: number
  kind: string
  title: string
  body: string | null
  href: string | null
}

export interface TopTake {
  id: string
  rank: number | null
  songId: string
  title: string | null
  artist: string | null
  score: number
  seconds: number
  name: string
  photo: string | null
  /** their profile is /u/<username> (none for a guest) */
  username?: string | null
  hasVoice: boolean
  voicePrivate?: boolean
  mine?: boolean
  meta: {
    from: number; to: number; start: number; keyOffset: number | null; toleranceCents?: number; scoringMode?: 'shape' | 'exact'
    /** the score and its parts as shown (after a change by Lemody) */
    scores?: Record<string, number | null>
    /** Lemody changed this take's score: the first score, and why (the reason only for its singer) */
    adjusted?: ScoreChange
  }
  /** opened by Lemody's admin panel */
  admin?: boolean
  /** the pitch line: time, midi (null: no voice), clarity, level */
  frames: { t: number[]; m: (number | null)[]; c: number[]; l?: (number | null)[] }
}

/** Today in the singer's own time zone (YYYY-MM-DD): the day a test counts on in their activity. */
export function localDay(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export interface TestDetails { title?: string | null; artist?: string | null; score?: number | null; scores?: Record<string, number | null> }
export interface ActivityDay { day: string; tests: number; seconds: number }
export interface ProfileTotals { testsStarted: number; testsFinished: number; seconds: number; average: number | null; last10: number | null; /** places on today's top 100, ever (one per song a day) */ topPlaces?: number; bestPlace?: number | null; /** days in the practice-today 100 */ practiceDays?: number; bestPracticePlace?: number | null; /** place on the all-time practice board, while in its 100 */ allTimePlace?: number | null }
export interface ProfileLink { kind: 'instagram' | 'youtube' | 'x' | 'facebook' | 'tiktok' | 'spotify' | 'soundcloud' | 'threads' | 'snapchat' | 'linkedin' | 'website'; url: string }
export interface PublicProfile extends ProfileTotals { username: string; photo: string | null; joined: number | null; days: ActivityDay[]; bio?: string; links?: ProfileLink[]; voice?: { low: number; high: number; mid: number } | null }
export interface HistoryTest {
  id: number
  day: string
  at: number
  songId: string | null
  title: string | null
  artist: string | null
  seconds: number
  score: number | null
  scores: Record<string, number | null> | null
}
export interface MyProfile extends PublicProfile {
  history: HistoryTest[]
}

/** Who practised longest (today or all time): the top 100. */
export interface PracticeEntry { rank: number; name: string; photo: string | null; username: string | null; seconds: number; tests: number; mine: boolean }
export interface PracticeBoardData { kind: 'today' | 'all'; resetsAt: number; entries: PracticeEntry[] }

export interface SiteStats {
  singers: number
  singersToday: number
  testsStarted: number
  testsFinished: number
  secondsSung: number
  songs: number
  inTop: number
  /** visitors, signedIn and joined are real people since midnight in India */
  today: { testsStarted: number; testsFinished: number; secondsSung: number; visitors?: number; signedIn?: number; joined?: number }
}

export const analyzer = {
  async health(): Promise<AnalyzerHealth | null> {
    try {
      // generous: a phone on mobile data can take a few seconds for the first connection
      const res = await fetch('/api/health', { signal: AbortSignal.timeout(8000) })
      if (!res.ok) return null
      return await res.json()
    } catch {
      return null
    }
  },
  analyzeUrl: (url: string) =>
    fetch('/api/songs/analyze', { method: 'POST', body: new URLSearchParams({ url }) }).then((r) => json<JobStatus>(r)),
  analyzeFile(file: File) {
    const fd = new FormData()
    fd.append('file', file)
    return fetch('/api/songs/analyze', { method: 'POST', body: fd }).then((r) => json<JobStatus>(r))
  },
  status: (id: string) => fetch(`/api/songs/${id}/status`).then((r) => json<JobStatus>(r)),
  cancel: (id: string) => fetch(`/api/songs/${id}/cancel`, { method: 'POST' }).then((r) => json<JobStatus>(r)),
  reference: (id: string) => fetch(`/api/songs/${id}/reference`).then((r) => json<ReferenceTrack>(r)),
  /** the song's video would not play here (YouTube's error code): Lemody looks for another upload of it */
  embedFail: (id: string, code: number) =>
    fetch(`/api/songs/${id}/embed-fail`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) }).catch(() => undefined),
  /** "Someone is practising" — the analyzer holds background work while this keeps coming. */
  activity: () => fetch('/api/activity', { method: 'POST' }).catch(() => undefined),
  /** someone got a result on this song: one more play for Explore */
  played: (id: string) => fetch(`/api/songs/${id}/played`, { method: 'POST' }).catch(() => undefined),
  /** today's top 100 of each difficulty */
  top: () => fetch('/api/top').then((r) => json<TopBoard>(r)),
  topTake: (id: string) => fetch(`/api/top/${id}${adminQuery(id)}`).then((r) => json<TopTake>(r)),
  topVoice: (id: string) =>
    fetch(`/api/top/${id}/voice${adminQuery(id)}`).then((r) => {
      if (!r.ok) throw new ApiError(r.status === 404 ? 'This take is no longer in today’s top.' : `Couldn’t load the take (${r.status})`, r.status)
      return r.arrayBuffer()
    }),
  /** would this score make today's top? */
  /** news from Lemody itself for you */
  notices: () => fetch('/api/me/notices').then((r) => json<Notice[]>(r)),
  topCheck: (score: number, songId: string, toleranceCents: number) =>
    fetch('/api/top/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ score, songId, toleranceCents }) })
      .then((r) => json<{ rank: number | null; reason: string | null }>(r)),
  /** a take that makes today's top: its result and pitch line (the voice only if the singer shares it) */
  topSubmit(meta: Record<string, unknown>, frames: string, voice?: Blob) {
    const fd = new FormData()
    fd.append('meta', JSON.stringify(meta))
    fd.append('frames', new Blob([frames], { type: 'application/json' }), 'frames.json')
    if (voice) fd.append('voice', voice, 'voice.wav')
    return fetch('/api/top/submit', { method: 'POST', body: fd }).then((r) => json<{ rank: number | null; id: string | null }>(r))
  },
  /** the singer's voice for their take: everyone may hear it, or (private) only they can */
  /** (no recording: the one already saved stays, only who may hear it changes) */
  topShareVoice(id: string, voice: Blob | null, priv = false) {
    const fd = new FormData()
    if (voice) fd.append('voice', voice, 'voice.wav')
    return fetch(`/api/top/${id}/${priv ? 'private-voice' : 'voice'}`, { method: 'POST', body: fd }).then((r) => json<{ ok: boolean }>(r))
  },
  /** the singer's cover: the whole song, with their voice where they sang (theirs only) */
  async topCover(id: string): Promise<{ blob: Blob; name: string }> {
    const r = await fetch(`/api/top/${id}/cover`)
    if (!r.ok) {
      const detail = await r.json().then((j) => j?.detail as string | undefined).catch(() => undefined)
      throw new ApiError(detail ?? `Couldn’t make the cover (${r.status})`, r.status)
    }
    const cd = r.headers.get('Content-Disposition') ?? ''
    const m = /filename\*=utf-8''([^;]+)/i.exec(cd) ?? /filename="?([^";]+)"?/i.exec(cd)
    return { blob: await r.blob(), name: m ? decodeURIComponent(m[1]) : 'my Lemody cover.m4a' }
  },
  stats: () => fetch('/api/stats').then((r) => json<SiteStats>(r)),
  leaderboard: (kind: 'today' | 'all') => fetch(`/api/leaderboard/${kind}`).then((r) => json<PracticeBoardData>(r)),
  /** a test started, or finished after `seconds` of singing (for the stats page) */
  countTest: (finished: boolean, seconds = 0, songId?: string | null, more: TestDetails = {}) =>
    fetch('/api/stats/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ finished, seconds, songId, day: localDay(), ...more }) }).catch(() => undefined),
  /** your profile: name, totals, the days you sang and every finished test */
  profile: () => fetch('/api/me/profile').then((r) => json<MyProfile>(r)),
  /** your bio and up to two links (on your public profile) */
  setAbout: (bio: string, links: ProfileLink[]) =>
    fetch('/api/me/about', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bio, links }) }).then((r) => json<{ bio: string; links: ProfileLink[] }>(r)),
  /** the voice test's result (shown as your voice type on your profile), or null to clear it */
  setVoice: (voice: { low: number; high: number; mid: number } | null) =>
    fetch('/api/me/voice', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ voice }) }).then((r) => json<{ voice: unknown }>(r)),
  setUsername: (username: string) =>
    fetch('/api/me/username', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username }) }).then((r) => json<{ username: string }>(r)),
  /** anyone's profile: their name, picture, when they joined and the days they sang */
  user: (username: string) => fetch(`/api/users/${encodeURIComponent(username)}`).then((r) => json<PublicProfile>(r)),
  findUsers: (q: string) => fetch(`/api/users?${new URLSearchParams({ q })}`).then((r) => json<{ username: string; photo: string | null }[]>(r)),
  /** every stored song, for search */
  catalog: () => fetch('/api/catalog').then((r) => json<CatalogItem[]>(r)).then((c) => (rememberPreviewTimes(c), c)),
  /** songs by a bit of their lyrics, typed any way: the line each one is on */
  searchLyrics: (q: string) =>
    fetch(`/api/search/lyrics?${new URLSearchParams({ q })}`).then((r) => json<{ id: string; line: string }[]>(r)),
  /** 10 seconds of a song (the most-sung part), to check it's the right one */
  preview: (id: string) =>
    fetch(`/api/songs/${id}/preview`).then((r) => {
      if (!r.ok) throw new ApiError(r.status === 404 ? 'No preview for this song yet.' : `Preview failed (${r.status})`, r.status)
      return r.blob()
    }),
  featured: () => fetch('/api/featured').then((r) => json<FeaturedItem[]>(r)),
  /** now: start right away, even while a song is open (otherwise it waits until nobody is practising) */
  prepareFeatured: (now = false) => fetch(`/api/featured/prepare${now ? '?now=true' : ''}`, { method: 'POST' }).then((r) => json<{ ok: boolean }>(r)),
  /** Send a song from this browser back to the analyzer (after it dropped it from its cache). */
  restore(id: string, reference: ReferenceTrack, backing: Blob, vocals: Blob) {
    const fd = new FormData()
    fd.append('reference', new Blob([JSON.stringify(reference)], { type: 'application/json' }), 'reference.json')
    fd.append('backing', backing, 'backing.m4a')
    fd.append('vocals', vocals, 'vocals.m4a')
    return fetch(`/api/songs/${id}/restore`, { method: 'POST', body: fd }).then((r) => json<{ ok: boolean; restored: boolean }>(r))
  },
  /** Ask Lemody to add a song (analysed later by hand); it lands in your songs when ready. */
  requestSong: (url: string) =>
    fetch('/api/requests', { method: 'POST', body: new URLSearchParams({ url }) }).then((r) =>
      json<{ state: 'ready' | 'requested'; id: string; title?: string | null; artist?: string | null; days?: number }>(r),
    ),
  requests: () => fetch('/api/requests').then((r) => json<SongRequest[]>(r)),
  /** everyone's requests (coming soon) */
  allRequests: () => fetch('/api/requests/all').then((r) => json<RequestBoard>(r)),
  /** a requested song, analysed on this device: everyone who asked gets it */
  fulfilRequest: (songId: string, target: string) =>
    fetch(`/api/requests/${songId}/fulfil`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target }) })
      .then((r) => json<{ ok: boolean }>(r)),
  /** A YouTube link: the song Lemody already has for it (maybe another upload of it), or null. */
  matchLink: (url: string) =>
    fetch(`/api/songs/match?${new URLSearchParams({ url })}`).then((r) => json<LinkMatch>(r)),
  cancelRequest: (id: string) => fetch(`/api/requests/${id}`, { method: 'DELETE' }).then((r) => json<{ ok: boolean }>(r)),
  /** The short-lived key a song's sound is handed out with (about an hour; the same address all that time). */
  audioKey: (id: string) => fetch(`/api/songs/${id}/audio-key`, { cache: 'no-store' }).then((r) => json<{ k: string }>(r)).then((o) => o.k).catch(() => ''), // (a server without keys: none needed)
  stemUrl: (id: string, stem: 'backing' | 'vocals', speed: number, semis: number, k: string) =>
    `/api/songs/${id}/audio/${stem}?speed=${speed}&semitones=${semis}&f=m4a&k=${k}`, // f: new address after the WAV → AAC change (old cache entries)
  align: (id: string, lines: { start: number; end: number; text: string }[]) =>
    fetch(`/api/songs/${id}/align`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lines }) }).then((r) =>
      json<{ status: 'running' | 'done' | 'failed' | 'unavailable'; lines?: ({ start: number; end: number; text: string }[] | null)[]; message?: string; error?: string }>(r),
    ),
  /** Time plain lyrics (no timestamps) to the singer, line by line. Poll until done. */
  alignPlain: (id: string, lines: string[]) =>
    fetch(`/api/songs/${id}/align-plain`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lines }) }).then((r) =>
      json<{ status: 'running' | 'done' | 'failed'; lines?: { text: string; start: number | null; end: number | null; words: { start: number; end: number; text: string }[] | null }[]; message?: string; error?: string }>(r),
    ),
  /** Every lyrics source at once (LRCLIB, NetEase, the video's captions, lyrics.ovh): best first. */
  /** With `songId`, versions are checked against the song's singing: the ones that fit come first. */
  lyrics: (title: string, artist: string, duration: number, videoId?: string, songId?: string) =>
    fetch(`/api/lyrics?${new URLSearchParams({ title, artist, duration: String(Math.round(duration)), videoId: videoId ?? '', songId: songId ?? '' })}`).then((r) =>
      json<LyricsResult>(r),
    ),
  /** Lines in another script: latin (English letters, any language) | deva (Hindi) | urdu. null = can't be converted. */
  script: (lines: string[], to: 'latin' | 'deva' | 'urdu') =>
    fetch('/api/lyrics/script', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lines, to }) }).then((r) =>
      json<{ lines: (string | null)[] }>(r),
    ),
}

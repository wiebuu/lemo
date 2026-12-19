// Small localStorage helpers. Everything is per-browser and optional: the app
// works if storage is blocked.

import { DEFAULT_WEIGHTS, type Weights } from '../lib/evaluation'
import type { Attempt, BreathMark, LyricLine, ReferenceNote } from '../lib/types'

import { events } from './events'

export type LyricsScript = 'original' | 'latin' | 'deva' | 'urdu'
export type ThemeName = 'studio' | 'ink' | 'sage' | 'velvet' | 'mono' | 'sunset' | 'ocean' | 'aurora' | 'ember' | 'sakura' | 'lavender' | 'citrus' | 'neon' | 'forest' | 'coffee'
/** Every theme comes in both. */
export type ThemeMode = 'dark' | 'light'
export const THEMES: ThemeName[] = ['ocean', 'mono', 'studio', 'ink', 'sage', 'velvet', 'sunset', 'aurora', 'ember', 'sakura', 'lavender', 'citrus', 'neon', 'forest', 'coffee']
/** Themes from earlier versions → their closest current one. */
const RENAMED: Record<string, ThemeName> = { stage: 'studio', midnight: 'ink', neon: 'velvet', serika: 'mono' }
/** line = one continuous melody line (default); bars = one block per note. */
export type MelodyView = 'line' | 'bars'
/** How much the pitch lines are smoothed for display (never affects scoring). */
export type LineDetail = 'smooth' | 'natural' | 'detailed'
/** shape = melody shape & expression (default, key/octave free); exact = also judge original pitch. */
export type ScoringMode = 'shape' | 'exact'
/** The sound effects' personality (uisfx packs). */
export type SfxPack = 'studio' | 'soft' | 'glass' | 'dreamy' | 'arcade' | 'zen'
export const SFX_PACKS: SfxPack[] = ['studio', 'soft', 'glass', 'dreamy', 'arcade', 'zen']
export interface GraphLayers {
  shape: boolean
  loudness: boolean
  exact: boolean
  timing: boolean
}

export interface Settings {
  theme: ThemeName
  /** dark or light: the same theme, its background and tones turned around */
  mode: ThemeMode
  /** true once the user picked a theme themselves (so defaults can improve for everyone else). */
  themePicked: boolean
  /** a quick colour shuffle over the theme (lib/tint.ts): 0 = the theme's own colours */
  tint: number
  toleranceCents: number
  /** Manual latency compensation in ms; null = use the browser's estimate. */
  latencyMs: number | null
  showGrid: boolean
  /** the song's video plays, muted, behind the graph (songs from YouTube) */
  videoBg: boolean
  showNoteNames: boolean
  melodyView: MelodyView
  lineDetail: LineDetail
  backingVolume: number
  guideVolume: number
  /** Volume of your own recorded take when listening back. */
  voiceVolume: number
  pxPerSec: number
  semitoneSpan: number
  tutorialDone: boolean
  /** the welcome guide was shown (first visit) */
  welcomeDone: boolean
  scoringMode: ScoringMode
  weights: Weights
  showOverall: boolean
  /** Show the recent-attempts bars on the results screen (off by default). */
  showHistory: boolean
  /** Draw breath marks on the graph. */
  showBreaths: boolean
  /** Lyrics script: as found, English letters (latin: any language, as it sounds), Hindi (deva) or Urdu. */
  lyricsScript: LyricsScript
  /** Lyrics only: the graph steps aside (it keeps running) and the lyrics sit big in the centre. */
  lyricsOnly: boolean
  /** Lyrics text size, 1 = normal (LYRICS_SCALE.min … max). */
  lyricsScale: number
  layers: GraphLayers
  /** Which default set of layers the saved ones were made from (see LAYERS_VERSION). */
  layersVersion: number
  /** Disco lights: glows at the screen's edges that pulse with the beat and follow the melody. */
  disco: boolean
  /** A take good enough for today's top is shared there (your name, photo, result and voice). */
  shareTop: boolean
  /** The singer said (once, with the age box ticked) that a take on today's top may be stored. */
  topConsent: boolean
  /** Little sounds on taps, toggles, results and notifications (never while a test records). */
  sfx: boolean
  sfxPack: SfxPack
  /** How loud the sound effects are, 0–1. */
  sfxVolume: number
  /** Phones: a light tap you can feel on presses (never while a test records). */
  haptics: boolean
}

/** How small / large the lyrics can be made. */
export const LYRICS_SCALE = { min: 0.6, max: 1.5, step: 0.05 } // smallest: lyrics-only on a small screen, long lines

export const DEFAULT_SETTINGS: Settings = {
  theme: 'ocean',
  mode: 'dark',
  themePicked: false,
  tint: 0,
  toleranceCents: 50,
  latencyMs: null,
  showGrid: true,
  videoBg: true,
  showNoteNames: true,
  melodyView: 'line',
  lineDetail: 'natural',
  backingVolume: 0.8,
  guideVolume: 0.5,
  voiceVolume: 1,
  pxPerSec: 140,
  semitoneSpan: 16,
  tutorialDone: false,
  welcomeDone: false,
  scoringMode: 'shape',
  weights: DEFAULT_WEIGHTS,
  showOverall: true,
  showHistory: false,
  showBreaths: true,
  lyricsScript: 'original',
  lyricsOnly: false,
  lyricsScale: 1,
  layers: { shape: true, loudness: false, exact: true, timing: false },
  layersVersion: 5,
  disco: false,
  shareTop: true,
  topConsent: false,
  sfx: true,
  sfxPack: 'studio',
  sfxVolume: 0.6,
  haptics: true,
}

export interface SongPrefs {
  lyrics?: LyricLine[]
  /** true: the singer chose, pasted or edited these lyrics — never replaced automatically */
  lyricsMine?: boolean
  /** found automatically for this "title · artist" — looked up again if the song is renamed */
  lyricsFor?: string
  /** the server's lyrics were from this time (its lyricsAt): newer ones there replace these */
  lyricsAt?: number
  breaths?: BreathMark[]
  chart?: { notes: ReferenceNote[]; source: string; tempo?: number }
  offsetMs?: number
  attempts?: Attempt[]
  /** when this was last changed (ms) — the newer copy wins when syncing with your account */
  updatedAt?: number
}

function read<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key)
    return v ? (JSON.parse(v) as T) : null
  } catch {
    return null
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage full or blocked — non-fatal */
  }
}

function signedInBefore(): boolean {
  try {
    return localStorage.getItem('lemo.signedIn') === '1'
  } catch {
    return false
  }
}

function pickTheme(saved: Partial<Settings>): ThemeName {
  // ocean for everyone, until a signed-in singer picks another (a guest's pick lasts the visit only)
  if (!saved.themePicked || !saved.theme || !signedInBefore()) return DEFAULT_SETTINGS.theme
  // a current name is kept as it is ("neon" was once another theme's name and is one again)
  const t = THEMES.includes(saved.theme) ? saved.theme : RENAMED[saved.theme]
  return t && THEMES.includes(t) ? t : DEFAULT_SETTINGS.theme
}

/** Bumped when the default graph layers change, to switch everyone over once. */
const LAYERS_VERSION = 5

export const persist = {
  settings: (): Settings => {
    const saved = read<Partial<Settings>>('lemo.settings') ?? {}
    delete (saved as Record<string, unknown>).ads // ad choices from when Lemody showed ads
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      theme: pickTheme(saved),
      mode: saved.mode === 'light' ? 'light' : 'dark',
      melodyView: saved.melodyView === 'bars' ? 'bars' : 'line',
      // 5: the natural line by default (switched over once; after that, what you pick stays)
      lineDetail: (saved.layersVersion ?? 0) >= 5 && (['smooth', 'natural', 'detailed'] as const).includes(saved.lineDetail as LineDetail) ? saved.lineDetail! : 'natural',
      weights: { ...DEFAULT_WEIGHTS, ...(saved.weights ?? {}) },
      // saved before the defaults changed: switched over once; after that, what you pick stays.
      // 3: timing off, real pitch on. 4: the loudness graph closed.
      layers: {
        ...DEFAULT_SETTINGS.layers, ...(saved.layers ?? {}),
        ...((saved.layersVersion ?? 0) < 3 ? { timing: false, exact: true } : {}),
        ...((saved.layersVersion ?? 0) < LAYERS_VERSION ? { loudness: false } : {}),
      },
      layersVersion: LAYERS_VERSION,
      sfxPack: SFX_PACKS.includes(saved.sfxPack as SfxPack) ? saved.sfxPack! : 'studio',
      sfxVolume: typeof saved.sfxVolume === 'number' ? Math.min(1, Math.max(0, saved.sfxVolume)) : DEFAULT_SETTINGS.sfxVolume,
    }
  },
  /** fromCloud: it came from your account — save it here without sending it back */
  saveSettings: (s: Settings, opts: { at?: number; fromCloud?: boolean } = {}) => {
    const at = opts.at ?? Date.now()
    write('lemo.settings', s)
    write('lemo.settings.at', at)
    if (!opts.fromCloud) events.emit('settingsSaved', s, at)
  },
  settingsAt: (): number => read<number>('lemo.settings.at') ?? 0,
  song: (id: string): SongPrefs => read<SongPrefs>(`lemo.song.${id}`) ?? {},
  saveSong: (id: string, prefs: SongPrefs, opts: { fromCloud?: boolean } = {}) => {
    const stamped = opts.fromCloud ? prefs : { ...prefs, updatedAt: Date.now() }
    write(`lemo.song.${id}`, stamped)
    if (!opts.fromCloud) events.emit('songSaved', id, stamped)
    return stamped
  },
  /** whose data this browser holds (Google uid) — so one person's data never syncs into another's account */
  owner: (): string | null => read<string>('lemo.owner'),
  setOwner: (uid: string) => write('lemo.owner', uid),
  /** a different person signed in: forget the previous person's settings and song data here
      (theirs is safe in their own account) */
  clearUserData: () => {
    try {
      const keys: string[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (k && (k === 'lemo.settings' || k === 'lemo.settings.at' || k === 'lemody.course' || k.startsWith('lemo.song.'))) keys.push(k)
      }
      keys.forEach((k) => localStorage.removeItem(k))
    } catch {
      /* storage blocked */
    }
  },
}

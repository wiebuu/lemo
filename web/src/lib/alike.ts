// Songs to sing instead of one that isn't ready: the same singer's first, then the best known in its language.

export interface Listed { id: string; title: string; artist?: string | null; lang?: string | null; light?: boolean; views?: number | null; sung?: number }

const people = (a?: string | null) => (a ?? '').toLowerCase().split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bx\b)\s*/).map((x) => x.trim()).filter(Boolean)

/** languages whose listeners often sing each other's songs (also in scripts/seo-pages.mjs) */
const NEAR = ['hi ur pa hr gw ku mr gu bn ne te ta kn ml', 'es pt it fr', 'id ms', 'ja ko zh'].map((x) => x.split(' '))

export function readyAlike<T extends Listed>(song: Listed | undefined, all: T[], n = 6): T[] {
  const by = new Set(people(song?.artist))
  const near = NEAR.find((g) => song?.lang && g.includes(song.lang)) ?? []
  const rank = (s: T) => (people(s.artist).some((p) => by.has(p)) ? 100 : 0) + (song?.lang && s.lang === song.lang ? 50 : s.lang && near.includes(s.lang) ? 25 : 0) + Math.log10((s.views ?? 0) + 1) + Math.log10((s.sung ?? 0) + 1) * 2
  return all
    .filter((s) => !s.light && s.id !== song?.id && s.id.startsWith('yt-'))
    .map((s) => [rank(s), s] as const)
    .sort((a, b) => b[0] - a[0])
    .slice(0, n)
    .map(([, s]) => s)
}

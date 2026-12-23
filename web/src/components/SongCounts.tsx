import type { CatalogItem } from '../api/analyzer'

/** A song's plays, for its info: YouTube views (counted once a week) and tests on Lemody. */
export function SongCounts({ song }: { song: CatalogItem | undefined }) {
  if (!song) return null
  return (
    <span className="block mb-1">
      {song.views != null && <span className="block">{song.views.toLocaleString()} plays on YouTube</span>}
      <span className="block">sung {(song.sung ?? 0).toLocaleString()} time{song.sung === 1 ? '' : 's'} on Lemody</span>
    </span>
  )
}

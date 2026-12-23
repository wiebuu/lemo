import { useState } from 'react'
import { Music2 } from 'lucide-react'
import { cx } from './ui'

/**
 * A song's picture, square: the middle of its video's own thumbnail (for most songs that is exactly the
 * album cover), or a note where it has none (an uploaded file, a video taken down).
 */
export function Cover({ id, className }: { id: string | null | undefined; className?: string }) {
  const video = id?.startsWith('yt-') ? id.slice(3) : null
  const [bad, setBad] = useState<string | null>(null)
  return (
    <span className={cx('relative block aspect-square overflow-hidden bg-sub-alt', className)}>
      <span className="absolute inset-0 flex items-center justify-center text-sub/60"><Music2 size="32%" className="max-w-6" /></span>
      {video && bad !== video && (
        <img src={`https://i.ytimg.com/vi/${video}/mqdefault.jpg`} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false}
          className="absolute inset-0 w-full h-full object-cover"
          onError={() => setBad(video)}
          // a missing video still answers with a small grey picture (120 px wide)
          onLoad={(e) => e.currentTarget.naturalWidth <= 120 && setBad(video)} />
      )}
    </span>
  )
}

import { Share2 } from 'lucide-react'
import { studio } from '../state/studio'
import { cx, Tip } from './ui'

const SITE = 'https://www.lemodysounds.online'

/** Songs anyone can open from a link: the shared library (not someone's own upload). */
export const shareable = (id: string) => /^yt-[\w-]{6,20}$/.test(id)

/** The link that opens this song ready to practise. */
export const songUrl = (id: string) => `${SITE}/?song=${encodeURIComponent(id)}`

/** Share the song's practice link: the phone's share sheet, or copied on a computer. */
export function ShareSongButton({ id, title, size = 14, className }: { id: string; title: string; size?: number; className?: string }) {
  if (!shareable(id)) return null
  const share = async () => {
    const url = songUrl(id)
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: `Sing ${title} on Lemody`, text: `Practise ${title} with me on Lemody`, url })
        return
      }
      await navigator.clipboard.writeText(url)
      studio.toast('link copied · anyone can open this song')
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') studio.toast(url, 5000) // no clipboard: show it to copy by hand
    }
  }
  return (
    <Tip tip="Share this song: a link that opens it ready to practise">
      <button type="button" aria-label="share this song" onClick={(e) => { e.stopPropagation(); void share() }}
        className={cx('p-1 -m-1 rounded-full text-sub hover:text-text transition-[color,transform] active:scale-90', className)}>
        <Share2 size={size} />
      </button>
    </Tip>
  )
}

import { Heart } from 'lucide-react'
import { SignInCard } from './SignInCard'
import { closeAsk, signInToLike, toggleLike, useLikes } from '../state/library'
import { cx, Tip } from './ui'
import { sfx } from '../lib/sfx'

/** ♥ on a song: keeps it in your "liked" tab (a guest is asked to sign in first). */
export function LikeButton({ id, size = 14, className }: { id: string; size?: number; className?: string }) {
  const { ids } = useLikes()
  const on = ids.includes(id)
  return (
    <Tip tip={on ? 'Liked · tap to unlike' : 'Like: keep it in your liked songs'}>
      <button type="button" aria-label={on ? 'unlike' : 'like'} aria-pressed={on}
        onClick={(e) => { e.stopPropagation(); sfx.play(on ? 'deselect' : 'reaction'); void toggleLike(id) }}
        className={cx('p-1 -m-1 rounded-full transition-[color,transform] active:scale-90', on ? 'text-main' : 'text-sub hover:text-text', className)}>
        <Heart size={size} className={cx(on && 'fill-current')} />
      </button>
    </Tip>
  )
}

/** A guest pressed ♥: sign in to keep liked songs. */
export function LikeAsk() {
  const { asking } = useLikes()
  if (!asking) return null
  return (
    <SignInCard icon={<Heart size={19} className="fill-current" />} title="Sign in to like songs"
      body="Your liked songs are kept in your account, on every device you sign in on."
      onSignIn={() => void signInToLike()} onClose={closeAsk} />
  )
}

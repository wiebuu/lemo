import { LogIn, Music2, Trophy } from 'lucide-react'
import { SignInCard } from './SignInCard'
import { signedIn, signInWithGoogle } from '../auth/firebase'
import { closeSignInAsk, useSignInAsk, type AskReason } from '../state/signInAsk'

const TEXT: Record<AskReason, { title: string; body: string; icon: typeof LogIn }> = {
  results: {
    title: 'Save your results',
    body: 'Sign in to keep every test, see your progress and streak, and get your name on today’s top.',
    icon: Trophy,
  },
  request: {
    title: 'Sign in to ask for a song',
    body: 'Song requests are kept in your account, so the song lands in your list once it’s added.',
    icon: Music2,
  },
}

/** A guest did something that needs an account: sign in with Google, or not now. */
export function SignInAsk() {
  const reason = useSignInAsk()
  if (!reason) return null
  const t = TEXT[reason]
  const Icon = t.icon
  const go = async () => {
    await signInWithGoogle()
    if (signedIn()) closeSignInAsk()
  }
  return <SignInCard icon={<Icon size={19} />} title={t.title} body={t.body} onSignIn={() => void go()} onClose={closeSignInAsk} />
}

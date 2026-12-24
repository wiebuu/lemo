import { applyTint } from './lib/tint'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary'
import { persist } from './state/persist'
import { installGuards } from './guards'
import { installStaleBuildReload, early, fetchPartsEarly } from './lib/staleBuild'
import { apiUrl, startAuth } from './auth/firebase'
import { AuthGate } from './components/AuthGate'
import { rememberLinkedSong } from './lib/linkedSong'
import { onPathChange, usePath } from './pages/router'
import { startAnalytics } from './lib/analytics'
import { adminView } from './lib/adminView'
import { installFeedback } from './state/feedback'
import { installAppHeight } from './lib/appHeight'

// Apply the saved theme before first paint (the canvas reads its colours on creation).
document.documentElement.dataset.theme = persist.settings().theme
document.documentElement.dataset.mode = persist.settings().mode
applyTint(persist.settings().tint, persist.settings().mode)
installAppHeight()
installGuards()
installStaleBuildReload()
fetchPartsEarly()
startAuth()
installFeedback()
// Lemody's own visitor counting (page views and visits; no IP kept): only on the live site
if (import.meta.env.PROD && !adminView()) startAnalytics(apiUrl('/api/a/hit'), onPathChange)

const SitePage = lazy(early(() => import('./pages/Pages').then((m) => ({ default: m.SitePage }))))
const PracticeApp = lazy(() => import('./practice/PracticeApp'))

/** About, Help, Privacy … open over the app (readable signed in or not); loaded when first opened. */
function Pages() {
  const path = usePath()
  return path === '/' ? null : (
    <Suspense fallback={<div className="fixed inset-0 z-[70] bg-bg" />}>
      {path === '/practice' ? <PracticeApp /> : <SitePage path={path} />}
    </Suspense>
  )
}

rememberLinkedSong()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary label="app">
      <AuthGate>
        <App />
      </AuthGate>
      <Pages />
    </ErrorBoundary>
  </StrictMode>,
)

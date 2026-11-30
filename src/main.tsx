import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { prefetchScreens, preloadScreen } from './components/nav/screens'
import { watchForUpdates } from './lib/appUpdate'
import { initTheme } from './lib/theme'

initTheme()
watchForUpdates()

const root = createRoot(document.getElementById('root')!)
const show = () => {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
  prefetchScreens()
}

// A deep link (/week, /today…) draws its screen at once instead of flashing "Loading…" first. Its
// code was requested alongside this file (see vite.config.ts), so the wait is short; it is capped
// in case the network is slow, and then the screen's usual loading state shows as before.
void Promise.race([preloadScreen(location.pathname), new Promise((done) => setTimeout(done, 2500))]).then(show)

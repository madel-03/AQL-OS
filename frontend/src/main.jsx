import './lib/legacy-storage.js'
import './lib/save-file.js'
import './styles/tokens.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'
import './styles/theme.css'
import './styles/workspace.css'
import './features/appearance/appearance.css'
import './features/studio/studio.css'
import App from './App.jsx'
import './styles/desk.css'
import './styles/finish.css'
import './styles/locken.css'
import './styles/mobile.css'

if (import.meta.env.PROD && !import.meta.env.LOCKEN_NATIVE &&
    !document.getElementById('root').hasAttribute('data-locken-desktop') && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {
    // The online app remains usable when offline storage is blocked.
  })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

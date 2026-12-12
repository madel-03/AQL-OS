import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'
import './styles/theme.css'
import './styles/workspace.css'
import './features/appearance/appearance.css'
import './features/studio/studio.css'
import App from './App.jsx'
import './styles/desk.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

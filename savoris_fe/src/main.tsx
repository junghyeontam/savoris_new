import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Weight files with per-subset unicode ranges; importing the single-subset files instead declares
// catch-all faces that make Chrome split letters like "ả" into a base and a misplaced mark
import '@fontsource/manrope/400.css'
import '@fontsource/manrope/500.css'
import '@fontsource/manrope/600.css'
import '@fontsource/manrope/700.css'
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/be-vietnam-pro/700.css'
// Condensed serif display: variable width (62.5–100%) and weight, with the Vietnamese subset
import '@fontsource-variable/noto-serif-display/wdth.css'
// Use the same Vietnamese-capable type system across guest and staff routes.
import './index.css'
import './styles/ds.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

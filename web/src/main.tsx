import { MotionConfig } from 'motion/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { initSystemTheme } from '@/lib/theme'
import { testNewDevice } from '@/lib/solidGlass'
import { warmGlassControls } from '@/lib/warmGlassControls'
import { App } from './App.tsx'
import { ServerGate } from './ServerGate.tsx'
import './index.css'

initSystemTheme()
warmGlassControls()
testNewDevice()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <div aria-hidden className="title-bar-drag" />
    <MotionConfig reducedMotion="user">
      <ServerGate>
        <App />
      </ServerGate>
    </MotionConfig>
  </StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((error: unknown) => console.warn('No offline support', error))
}

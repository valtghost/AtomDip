import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './index.css'

createRoot(document.getElementById('root')).render(<App />)

// Service worker solo en producción (en dev interferiría con el HMR de Vite).
// Ruta relativa: funciona bajo cualquier subruta, p. ej. GitHub Pages /<repo>/.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {})
  })
}

import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { initLang } from './lib/useLang.js'
import { preloadSleep } from './components/sleep/lazy.jsx'
import './index.css'

initLang().then(() => createRoot(document.getElementById('root')).render(<App />))

// Service worker solo en producción (en dev interferiría con el HMR de Vite).
// Ruta relativa: funciona bajo cualquier subruta, p. ej. GitHub Pages /<repo>/.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {})
    // El creador de temas y las pantallas de Sueño no frenan el arranque, pero se dejan en la caché para usarlo sin conexión (también tras una versión nueva que no cambie sw.js).
    navigator.serviceWorker.ready.then(() => setTimeout(() => { import('./components/ThemeStudio.jsx').catch(() => {}); preloadSleep() }, 5000))
  })
}

// Modo prueba del perfil (dev/): solo con `npm run dev`. Al compilar esto desaparece, y devOnlyPlugin (vite.config.js) lo garantiza.
if (import.meta.env.DEV) import('../dev/index.jsx')

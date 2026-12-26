import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { initLang } from './lib/useLang.js'
import { load, preloadParts } from './components/later.jsx'
import { padStore } from './lib/notepad.js'
import './index.css'

// El bloc de notas quedó abierto: se pide ya, a la vez que arranca la app. Pedirlo al montar lo dejaba detrás de todo lo demás (hasta 2 s en un equipo ocupado).
if (padStore.get().open) load('notePad').catch(() => {})

initLang().then(() => createRoot(document.getElementById('root')).render(<App />))

// El resto de la app, en los ratos libres y con Hoy ya a la vista: al abrir una pestaña o un modal ya está aquí, y una pestaña abierta durante
// días no tiene que pedir nada de una versión que ya no existe.
window.addEventListener('load', () => setTimeout(preloadParts, 1500))

// Service worker solo en producción (en dev interferiría con el HMR de Vite).
// Ruta relativa: funciona bajo cualquier subruta, p. ej. GitHub Pages /<repo>/.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}) })
}

// Modo prueba del perfil (dev/): solo con `npm run dev`. Al compilar esto desaparece, y devOnlyPlugin (vite.config.js) lo garantiza.
if (import.meta.env.DEV) import('../dev/index.jsx')

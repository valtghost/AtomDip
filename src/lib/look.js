// Apariencia: tema de color y efecto neón. Los tonos de la app viven en index.css ([data-theme], [data-neon]);
// aquí van los de la vista previa y los de la barra del navegador (tests/theme.test.js comprueba que coincidan).
export const LOOK_KEY = 'atomdip:look' // { theme, neon, at }. 'atomdip:theme' es otra cosa: claro u oscuro
export const DEFAULT_THEME = 'cyber-cyan'
export const THEMES = {
  'cyber-cyan': { name: 'Ciber Cian', bg: '#07090F', card: '#0F1420', text: '#F0F4FF', accent: '#00F0FF', ok: '#00FFC8', danger: '#FF2E63', dipas: ['#9D4EDD', '#00F0FF'] },
  'violet-pulse': { name: 'Pulso Violeta', bg: '#0C0714', card: '#160D26', text: '#F3EEFF', accent: '#BC13FE', ok: '#00F0FF', danger: '#FF2E97', dipas: ['#BC13FE', '#8E5DFF'] },
  synthwave: { name: 'Noche Synthwave', bg: '#12081F', card: '#1D1030', text: '#F8F0FF', accent: '#FF6A00', ok: '#B620E0', danger: '#FF2E63', dipas: ['#FF6A00', '#B620E0'] },
  'laser-green': { name: 'Verde Láser', bg: '#0B0B0B', card: '#141714', text: '#ECFDF5', accent: '#39FF14', ok: '#00FFC8', danger: '#FF5F1F', dipas: ['#39FF14', '#00FFC8'] },
}
export const LIGHT_BAR = '#F8FAFC'

export const defaultLook = () => ({ theme: DEFAULT_THEME, neon: true, at: 0 })

// at: cuándo se eligió (ms); 0 = nunca. Un tema que esta versión no conoce cae al predeterminado.
export function validateLook(raw) {
  const at = Number.isFinite(raw?.at) && raw.at > 0 ? Math.floor(raw.at) : 0
  if (!at) return defaultLook()
  return { theme: Object.hasOwn(THEMES, raw.theme) ? raw.theme : DEFAULT_THEME, neon: raw.neon !== false, at }
}

// Entre dos dispositivos gana la última elección: nunca hay que preguntar.
export const mergeLook = (a, b) => (b.at > a.at ? b : a)
export const sameLook = (a, b) => a.theme === b.theme && a.neon === b.neon && a.at === b.at
// La elección nueva siempre es posterior a la que se está viendo, aunque el reloj vaya atrasado.
export const changeLook = (look, patch, now = Date.now()) => validateLook({ ...look, ...patch, at: Math.max(now, look.at + 1) })

export function readLook(store = localStorage) {
  try { return validateLook(JSON.parse(store.getItem(LOOK_KEY))) } catch { return defaultLook() }
}

export const barColor = (theme, dark) => (dark ? THEMES[theme].bg : LIGHT_BAR)

// El script de index.html hace lo mismo antes del primer pintado.
export function paintLook({ theme, neon }, dark, doc = document) {
  const root = doc.documentElement
  root.classList.toggle('dark', dark)
  root.dataset.theme = theme
  root.dataset.neon = neon ? 'on' : 'off'
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', barColor(theme, dark))
}

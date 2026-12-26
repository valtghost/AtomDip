// Apariencia: base (oscura o clara), familia (Neón o Sin neón) y tema. Los tonos de la app viven en index.css
// (.dark, [data-theme], [data-neon]); aquí van los de la vista previa y los de la barra del navegador
// (tests/theme.test.js comprueba que coincidan). Además de esos ocho, themeId puede ser una paleta adicional (PALETTES, palette.js) o un tema
// del usuario (ownThemes.js): sus tonos se calculan y se escriben en <html>.
import { tr } from './i18n.js'
import { stable } from './digest.js'
import { modeOfColors, PALETTES, swatch, tokensOf } from './palette.js'
import { cleanThemes, dropTheme, mergeThemes, ownTheme } from './ownThemes.js'
export const LOOK_KEY = 'atomdip:look' // { baseMode, neonMode, themeId, at, baseAt, daily?: { on, at }, themes?: [ver ownThemes.js] }
export const PAINT_KEY = 'atomdip:paint' // los tonos ya calculados del tema elegido, para que index.html los ponga antes del primer pintado
export const OLD_BASE_KEY = 'atomdip:theme' // 'light' | 'dark': donde estaba el modo claro antes. Solo se lee para migrar.
export const DEFAULT_THEME = 'cyber-cyan'
const p = (bg, card, text, accent, ok, danger) => ({ bg, card, text, accent, ok, danger })
const day = (bg, accent, ok, danger) => p(bg, '#FFFFFF', '#1E293B', accent, ok, danger)
// El orden dentro de cada familia importa: al cambiar de familia se pasa al tema del mismo puesto.
export const THEMES = {
  'cyber-cyan': { get name() { return tr('Ciber Cian') }, neon: 'on', dark: p('#07090F', '#0F1420', '#F0F4FF', '#00F0FF', '#00FFC8', '#FF2E63'), light: day('#F8FAFC', '#0C6B85', '#046C4E', '#BE123C'), dipas: ['#9D4EDD', '#00F0FF'] },
  'violet-pulse': { get name() { return tr('Pulso Violeta') }, neon: 'on', dark: p('#0C0714', '#160D26', '#F3EEFF', '#BC13FE', '#00F0FF', '#FF2E97'), light: day('#F9F5FE', '#8A12BE', '#0C6B85', '#B80F5B'), dipas: ['#BC13FE', '#8E5DFF'] },
  synthwave: { get name() { return tr('Noche Synthwave') }, neon: 'on', dark: p('#12081F', '#1D1030', '#F8F0FF', '#FF6A00', '#B620E0', '#FF2E63'), light: day('#FEF7F1', '#A84300', '#8A16AB', '#BE123C'), dipas: ['#FF6A00', '#B620E0'] },
  'laser-green': { get name() { return tr('Verde Láser') }, neon: 'on', dark: p('#0B0B0B', '#141714', '#ECFDF5', '#39FF14', '#00FFC8', '#FF5F1F'), light: day('#F4FAF2', '#176B0B', '#0A6A5D', '#AD3805'), dipas: ['#39FF14', '#00FFC8'] },
  'jade-obsidian': { get name() { return tr('Jade Obsidiana') }, neon: 'off', dark: p('#0A0D0C', '#121816', '#E8F0EC', '#10B981', '#34D399', '#E63946'), light: day('#F2F8F5', '#06694A', '#28702F', '#B92532'), dipas: ['#34D399', '#10B981'] },
  'slate-amber': { get name() { return tr('Pizarra Ámbar') }, neon: 'off', dark: p('#0F1115', '#171B22', '#ECEEF2', '#E09F3E', '#52B788', '#D64045'), light: day('#FAF7F1', '#8A5300', '#2A6B4A', '#B02A30'), dipas: ['#E8B260', '#D08C2B'] },
  'nordic-steel': { get name() { return tr('Acero Nórdico') }, neon: 'off', dark: p('#0D1117', '#161D26', '#E6EDF3', '#58A6FF', '#3FB950', '#F85149'), light: day('#F1F5FA', '#0B5CAD', '#1A6E2E', '#B8231C'), dipas: ['#79B8FF', '#4A94EA'] },
  'charcoal-crimson': { get name() { return tr('Carbón Carmesí') }, neon: 'off', dark: p('#110C0E', '#1B1316', '#F3EAEC', '#D9777F', '#84A98C', '#C1121F'), light: day('#FBF5F6', '#8F4453', '#456B4C', '#C1121F'), dipas: ['#E3939A', '#C96A73'] },
}
export const family = (neonMode) => Object.keys(THEMES).filter((id) => THEMES[id].neon === neonMode)
// El tema de esa familia que ocupa el mismo puesto que `id` en la suya.
export const themeIn = (neonMode, id) => (THEMES[id].neon === neonMode ? id : family(neonMode)[family(THEMES[id].neon).indexOf(id)])

export const defaultLook = () => ({ baseMode: 'dark', neonMode: 'on', themeId: DEFAULT_THEME, at: 0, baseAt: 0 })

const time = (t) => (Number.isFinite(t) && t > 0 ? Math.floor(t) : 0)
// at / baseAt: cuándo se eligieron el tema (con su familia) y la base, en ms; 0 = nunca.
// Un tema desconocido cae al primero de su familia, y uno de la otra familia, al de su mismo puesto.
// Lee también lo de antes, { theme, neon, at }: el neón apagado pasa al tema sobrio del mismo puesto.
// Las paletas adicionales y los temas propios no tienen resplandor: van con la familia Sin neón.
export function validateLook(raw) {
  const old = raw && typeof raw === 'object' && !Object.hasOwn(raw, 'themeId')
  const id = old ? raw.theme : raw?.themeId
  const mode = old ? (raw.neon === false ? 'off' : 'on') : raw?.neonMode
  const look = defaultLook()
  look.at = time(raw?.at)
  look.baseAt = time(raw?.baseAt)
  const themes = cleanThemes(raw?.themes)
  if (themes.length) look.themes = themes
  if (look.at && !old && (Object.hasOwn(PALETTES, id) || ownTheme(look, id))) {
    look.neonMode = 'off'
    look.themeId = id
  } else if (look.at) {
    const known = Object.hasOwn(THEMES, id)
    look.neonMode = mode === 'on' || mode === 'off' ? mode : known ? THEMES[id].neon : 'on'
    look.themeId = known ? themeIn(look.neonMode, id) : family(look.neonMode)[0]
  }
  if (look.baseAt && raw.baseMode === 'light') look.baseMode = 'light'
  if (time(raw?.daily?.at)) look.daily = { on: raw.daily.on !== false, at: time(raw.daily.at) }
  return look
}

// Entre dos dispositivos gana la última elección, por separado para el tema y para la base: nunca hay que
// preguntar. Con la misma fecha manda siempre el mismo valor, para que los dispositivos acaben iguales.
const later = (a, b, at, key) => (b[at] !== a[at] ? b[at] > a[at] : b[key] > a[key])
export function mergeLook(a, b) {
  const { themeId, neonMode, at } = later(a, b, 'at', 'themeId') ? b : a
  const { baseMode, baseAt } = later(a, b, 'baseAt', 'baseMode') ? b : a
  const [x, y] = [a.daily, b.daily]
  const daily = x && y ? (y.at !== x.at ? (y.at > x.at ? y : x) : x.on ? y : x) : x || y
  return validateLook({ baseMode, neonMode, themeId, at, baseAt, daily, themes: mergeThemes(a.themes, b.themes) }) // si el elegido se borró, cae a uno base
}
// ¿Se muestra la tarjeta diaria de «Hoy»? Sin haberlo elegido, sí. Solo se guarda al elegirlo.
export const dailyOn = (look) => look.daily?.on !== false
export const sameLook = (a, b) => Object.keys(defaultLook()).every((k) => a[k] === b[k]) && a.daily?.on === b.daily?.on && a.daily?.at === b.daily?.at && stable(a.themes || []) === stable(b.themes || [])

// patch: { baseMode } | { neonMode } | { themeId } (trae su familia) | { daily: true | false }. La elección nueva siempre es posterior a
// la que se está viendo, aunque el reloj vaya atrasado. Pasar de una paleta adicional o propia a otra familia lleva a su primer tema.
export function changeLook(look, patch, now = Date.now()) {
  const next = { ...look, ...patch, ...('daily' in patch ? { daily: { on: patch.daily, at: Math.max(now, (look.daily?.at || 0) + 1) } } : {}) }
  if (patch.baseMode) next.baseAt = Math.max(now, look.baseAt + 1)
  if (patch.themeId || patch.neonMode) next.at = Math.max(now, look.at + 1)
  if (patch.themeId && Object.hasOwn(THEMES, patch.themeId)) next.neonMode = THEMES[patch.themeId].neon
  else if (patch.neonMode && !Object.hasOwn(THEMES, look.themeId)) next.themeId = family(patch.neonMode)[0]
  return validateLook(next)
}
// Borra un tema propio. Si era el que se veía, vuelve al primero de los sobrios.
export function removeTheme(look, id, now = Date.now()) {
  const next = look.themeId === id ? changeLook(look, { themeId: family('off')[0] }, now) : look
  return validateLook({ ...next, themes: dropTheme(look, id, now) })
}

// Antes el modo claro se guardaba aparte y sin fecha. 'light' solo podía ser una elección: cuenta como la más
// antigua posible (baseAt 1). 'dark' se escribía solo al abrir la app: no cuenta.
export function readLook(store = localStorage) {
  let raw = null
  try { raw = JSON.parse(store.getItem(LOOK_KEY)) } catch {}
  const look = validateLook(raw)
  try {
    if (!Object.hasOwn(Object(raw), 'baseMode') && store.getItem(OLD_BASE_KEY) === 'light') return { ...look, baseMode: 'light', baseAt: 1 }
  } catch {}
  return look
}

// Los 7 colores de una paleta adicional o de un tema propio; null si es uno de los ocho.
export const paletteOf = (look) => (Object.hasOwn(PALETTES, look.themeId) ? PALETTES[look.themeId][look.baseMode] : ownTheme(look, look.themeId)?.colors || null)
// Claro u oscuro de verdad: un tema propio lo decide con su fondo.
export const modeOf = (look) => { const c = ownTheme(look, look.themeId)?.colors; return c ? modeOfColors(c) : look.baseMode }
export const colorsOf = (look) => (Object.hasOwn(THEMES, look.themeId) ? THEMES[look.themeId][look.baseMode] : swatch(paletteOf(look)))

// El script de index.html hace lo mismo antes del primer pintado.
export function paintLook(look, doc = document) {
  const root = doc.documentElement
  const colors = paletteOf(look)
  const vars = colors ? tokensOf(colors) : {}
  root.classList.toggle('dark', modeOf(look) === 'dark')
  root.dataset.theme = look.themeId
  root.dataset.neon = look.neonMode
  if (root.style) {
    for (const k of [...root.style]) if (k.startsWith('--') && !Object.hasOwn(vars, k)) root.style.removeProperty(k)
    for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
  }
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', colorsOf(look).bg)
}
export function cachePaint(look, store = localStorage) {
  const colors = paletteOf(look)
  try {
    if (!colors) store.removeItem(PAINT_KEY)
    else store.setItem(PAINT_KEY, JSON.stringify({ id: look.themeId, own: !Object.hasOwn(PALETTES, look.themeId), dark: modeOf(look) === 'dark', bar: colorsOf(look).bg, vars: tokensOf(colors) }))
  } catch {}
}

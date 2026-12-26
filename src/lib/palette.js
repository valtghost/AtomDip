// Temas hechos de 7 colores (las paletas adicionales y los del usuario): validación, contraste WCAG y cálculo del resto de los tonos de
// index.css. Lógica pura. Los ocho temas de siempre no pasan por aquí: sus tonos siguen en index.css.
//
// Lo que se pinta sale siempre de tokensOf(), que antes corrige los colores (fixColors): un tema guardado a mano, bajado de la nube o venido de
// un respaldo nunca puede dejar la app ilegible.
import { m } from './i18n.js'

// bg: fondo · card: superficie · line: borde · text, soft: texto principal y secundario · accent: acción · accent2: hecho, positivo y Dipas
export const COLOR_KEYS = ['bg', 'card', 'line', 'text', 'soft', 'accent', 'accent2']
const HEX = /^#[0-9a-f]{6}$/i
export const isHex = (x) => typeof x === 'string' && HEX.test(x)
// -> los 7 colores en mayúsculas, o null si falta uno o no es un hexadecimal exacto (nada más llega al CSS)
export const cleanColors = (raw) => (raw && typeof raw === 'object' && COLOR_KEYS.every((k) => Object.hasOwn(raw, k) && isHex(raw[k])) ? Object.fromEntries(COLOR_KEYS.map((k) => [k, raw[k].toUpperCase()])) : null)

const c7 = (...list) => Object.fromEntries(COLOR_KEYS.map((k, i) => [k, list[i]]))
export const PALETTES = {
  'obsidian-gold': { name: m('Obsidian Gold'), dark: c7('#0B0B0C', '#151517', '#2B2A27', '#F3EFE6', '#A8A296', '#D4AF37', '#8FB996'), light: c7('#FAF8F2', '#FFFFFF', '#E4DDCB', '#26231B', '#625B4A', '#7A5C00', '#3F6B4A') },
  'alpine-slate': { name: m('Alpine Slate'), dark: c7('#10151A', '#182028', '#2D3843', '#E8EDF2', '#A3B0BC', '#7FB2D6', '#7CC4A4'), light: c7('#F3F6F8', '#FFFFFF', '#D5DEE5', '#1D2730', '#4F5D6A', '#2B6489', '#2D6B50') },
  'botanical-moss': { name: m('Botanical Moss'), dark: c7('#0D110C', '#161C14', '#2C3628', '#EBF0E4', '#A0AB95', '#9CBF6B', '#5FBF9A'), light: c7('#F5F8F0', '#FFFFFF', '#D6DFCA', '#222A1C', '#535F49', '#4A6B1E', '#1F6B54') },
  sandstone: { name: m('Sandstone'), dark: c7('#15110D', '#1F1A14', '#3A3126', '#F4ECE0', '#B5A692', '#E0A77A', '#9DB98A'), light: c7('#FAF5EC', '#FFFFFF', '#E6DAC6', '#2E261C', '#655843', '#8A4F24', '#4C6B3A') },
  'nordic-ice': { name: m('Nordic Ice'), dark: c7('#0B1218', '#131D26', '#263643', '#EAF4FA', '#97ABB9', '#8FD8EE', '#7FD1B5'), light: c7('#F2F8FB', '#FFFFFF', '#CFE0E9', '#16252F', '#4A5F6C', '#0F6580', '#1B6B57') },
}

// ---------- Color ----------

export const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
export const toHex = (c) => `#${c.map((n) => n.toString(16).padStart(2, '0')).join('')}`.toUpperCase()
const lum = (c) => c.reduce((s, n, i) => { const x = n / 255; return s + (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i] }, 0)
export function ratio(a, b) {
  const [x, y] = [lum(a), lum(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
export const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t))
const WHITE = [255, 255, 255]
const BLACK = [0, 0, 0]
const worst = (c, on) => Math.min(...on.map((s) => ratio(c, s)))
// El tono más parecido a c que llega a `min` sobre todas las superficies, acercándolo a blanco o negro (`to`).
function reach(c, on, min, to) {
  for (let i = 0; i < 50; i++) { const x = mix(c, to, i / 50); if (worst(x, on) >= min) return x }
  return to
}

// ¿Tema claro u oscuro? Lo decide el fondo: el que se lea mejor con texto blanco es oscuro.
export const modeOfColors = (colors) => (ratio(WHITE, toRgb(colors.bg)) >= ratio(BLACK, toRgb(colors.bg)) ? 'dark' : 'light')
const inkOf = (colors) => (modeOfColors(colors) === 'dark' ? WHITE : BLACK)
// Donde hay texto: fondo, tarjeta, relieve al pasar el cursor y relleno de los controles.
const surfaces = (bg, card, ink) => [bg, card, mix(card, ink, 0.07), mix(card, ink, 0.14)]

const AA = 4.5
const SHAPE = 3
const ROOM = 7 // lo que el fondo y la tarjeta dejan al mejor texto posible: así caben también el secundario y los acentos
// Los pares que mira el creador. id: room | text | soft | accent | accent2 -> { id, ratio, min, ok }
export function contrast(colors) {
  const c = Object.fromEntries(COLOR_KEYS.map((k) => [k, toRgb(colors[k])]))
  const ink = inkOf(colors)
  const all = surfaces(c.bg, c.card, ink)
  const both = [c.bg, c.card]
  return [['room', worst(ink, both), ROOM], ['text', worst(c.text, all), AA], ['soft', worst(c.soft, all), AA], ['accent', worst(c.accent, both), SHAPE], ['accent2', worst(c.accent2, both), SHAPE]]
    .map(([id, r, min]) => ({ id, ratio: r, min, ok: r >= min }))
}
export const isLegible = (colors) => contrast(colors).every((x) => x.ok)

// Los mismos colores si ya se leen; si no, lo mínimo para que se lean.
export function fixColors(colors) {
  const c = Object.fromEntries(COLOR_KEYS.map((k) => [k, toRgb(colors[k])]))
  const ink = inkOf(colors)
  const paper = ink === WHITE ? BLACK : WHITE
  c.bg = reach(c.bg, [ink], ROOM, paper)
  c.card = reach(c.card, [ink], ROOM, paper)
  const all = surfaces(c.bg, c.card, ink)
  for (const k of ['text', 'soft']) c[k] = reach(c[k], all, AA, ink)
  for (const k of ['accent', 'accent2']) c[k] = reach(c[k], [c.bg, c.card], SHAPE, ink)
  return Object.fromEntries(COLOR_KEYS.map((k) => [k, toHex(c[k])]))
}

// ---------- Tonos derivados ----------

// Alerta, aviso e información no se eligen: significan lo mismo en todos los temas. Colores de hábitos, rachas y rangos: los de index.css
// (tests/palette.test.js comprueba que coincidan), ajustados a cada superficie.
const STATE = {
  dark: { danger: [248, 81, 73], warn: [217, 164, 65], info: [127, 166, 217] },
  light: { danger: [185, 37, 50], warn: [128, 86, 0], info: [31, 92, 158] },
}
export const FIXED = {
  dark: {
    'hue-teal': '0 240 255', 'hue-emerald': '0 255 200', 'hue-violet': '157 78 221', 'hue-rose': '255 46 99', 'hue-amber': '255 184 0', 'hue-orange': '255 107 0', 'hue-sky': '58 134 255', 'hue-slate': '148 163 184',
    'tier-1': '148 163 184', 'tier-1-hi': '208 160 76', 'tier-2': '104 178 190', 'tier-2-hi': '206 226 230', 'tier-3': '150 116 188', 'tier-3-hi': '132 186 196', 'tier-4': '200 84 100', 'tier-4-hi': '216 176 100',
    'rank-1': '125 138 158', 'rank-2': '116 156 98', 'rank-3': '108 150 194', 'rank-4': '204 156 84', 'rank-5': '148 126 196', 'rank-6': '90 168 154', 'rank-7': '200 96 134',
  },
  light: {
    'hue-teal': '12 107 133', 'hue-emerald': '4 108 78', 'hue-violet': '126 34 206', 'hue-rose': '190 18 60', 'hue-amber': '133 88 0', 'hue-orange': '175 54 10', 'hue-sky': '29 78 216', 'hue-slate': '71 85 105',
    'tier-1': '71 85 105', 'tier-1-hi': '175 54 10', 'tier-2': '12 107 133', 'tier-2-hi': '8 84 104', 'tier-3': '126 34 206', 'tier-3-hi': '12 107 133', 'tier-4': '190 18 60', 'tier-4-hi': '158 98 0',
    'rank-1': '100 113 132', 'rank-2': '62 122 40', 'rank-3': '40 110 180', 'rank-4': '166 98 0', 'rank-5': '118 72 200', 'rank-6': '8 126 116', 'rank-7': '190 18 90',
  },
}

let last = { key: '', out: null }
// colores -> { '--accent': 'r g b', … }: lo que paintLook escribe en <html> y la vista previa del creador en su caja.
export function tokensOf(colors) {
  const key = COLOR_KEYS.map((k) => colors[k]).join()
  if (last.key === key) return last.out
  const c = Object.fromEntries(Object.entries(fixColors(colors)).map(([k, v]) => [k, toRgb(v)]))
  const mode = modeOfColors(colors)
  const ink = mode === 'dark' ? WHITE : BLACK
  const [, , raised, fill] = surfaces(c.bg, c.card, ink)
  const both = [c.bg, c.card]
  // Como texto pequeño, también sobre su propio tinte (10 a 12 %).
  const asText = (x) => reach(x, [c.bg, c.card, raised, ...both.map((s) => mix(s, x, 0.12))], AA, ink)
  const over = (x) => (ratio(BLACK, x) >= ratio(WHITE, x) ? BLACK : WHITE)
  const hover = (x) => mix(x, over(x) === BLACK ? WHITE : BLACK, 0.18) // siempre hacia donde su texto se lee mejor
  const field = reach(mix(c.line, ink, 0.15), [c.card], 2, ink) // borde de los campos
  const mid = reach(mix(c.soft, c.card, 0.3), [c.card], SHAPE, ink)
  const strong = mix(c.soft, c.text, 0.5)
  const danger = reach(STATE[mode].danger, both, SHAPE, ink)
  const out = {
    line: c.line, 'slate-400': mode === 'dark' ? c.soft : mid, 'slate-500': mode === 'dark' ? mid : c.soft,
    ...(mode === 'dark'
      ? { 'ink-950': c.bg, 'ink-900': c.card, 'ink-800': raised, 'ink-700': fill, 'ink-600': field, frost: c.text, 'slate-300': strong }
      : { 'slate-50': c.bg, paper: c.card, 'slate-100': raised, 'slate-200': fill, 'slate-300': field, 'slate-600': c.soft, 'slate-700': strong, 'slate-800': c.text, 'slate-900': c.text }),
    accent: c.accent, 'accent-hover': hover(c.accent), 'accent-text': asText(c.accent), 'on-accent': over(c.accent),
    ok: c.accent2, 'ok-text': asText(c.accent2), 'on-ok': over(c.accent2),
    danger, 'danger-hover': hover(danger), 'danger-text': asText(danger), 'on-danger': over(danger),
    warn: asText(STATE[mode].warn), info: asText(STATE[mode].info),
    // El texto de su botón es negro en todos los temas: el degradado se aclara lo justo (5,5 deja margen a las mezclas del medio).
    dipas: c.accent, 'dipas-text': asText(c.accent), 'dipas-from': reach(c.accent, [BLACK], 5.5, WHITE), 'dipas-to': reach(c.accent2, [BLACK], 5.5, WHITE),
  }
  for (const [k, v] of Object.entries(FIXED[mode])) {
    const x = v.split(' ').map(Number)
    out[k] = reach(x, both, SHAPE, ink)
    if (k.startsWith('hue-')) out[`${k}-text`] = asText(x)
  }
  last = { key, out: Object.fromEntries(Object.entries(out).map(([k, v]) => [`--${k}`, v.join(' ')])) }
  return last.out
}

// Para las tarjetas de elección y la barra del navegador.
export function swatch(colors) {
  const c = fixColors(colors)
  return { bg: c.bg, card: c.card, text: c.text, accent: c.accent, ok: c.accent2, danger: toHex(STATE[modeOfColors(colors)].danger) }
}
// ¿El acento secundario (hecho, positivo) se confunde con el rojo de alerta?
export const nearAlert = (colors) => Math.hypot(...toRgb(colors.accent2).map((x, i) => x - STATE[modeOfColors(colors)].danger[i])) < 80

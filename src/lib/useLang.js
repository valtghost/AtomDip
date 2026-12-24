import { useSyncExternalStore } from 'react'
import { addDict, DEFAULT_LANG, hasDict, isLang, LANG_KEY, langOf, LANGS, useDict } from './i18n.js'

// Idioma de la interfaz en el navegador: qué diccionario se descarga y cuándo se repinta. El español va en el propio código.
// Para añadir otro idioma: su entrada en LANGS (i18n.js), src/lang/<id>.json con las mismas claves y su línea aquí. También public/manifest.<id>.webmanifest.
const FILES = { en: new URL('../lang/en.json', import.meta.url).href }

const subs = new Set()
const saved = () => { try { const id = localStorage.getItem(LANG_KEY); return isLang(id) ? id : DEFAULT_LANG } catch { return DEFAULT_LANG } }

async function load(id) {
  if (hasDict(id)) return
  const res = await fetch(FILES[id])
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  addDict(id, await res.json())
}

function apply(id) {
  useDict(id)
  document.documentElement.lang = langOf()
  document.querySelector('link[rel="manifest"]')?.setAttribute('href', id === DEFAULT_LANG ? './manifest.webmanifest' : `./manifest.${id}.webmanifest`)
  subs.forEach((fn) => fn())
}

// Lo último que se pidió manda, aunque su diccionario tarde más en llegar.
let wanted = ''
async function change(id) {
  wanted = id
  await load(id)
  if (wanted === id) apply(id)
}

// Antes del primer pintado. Si el diccionario no llega, la app abre en español y la preferencia se conserva para la próxima vez.
export async function initLang() {
  window.addEventListener('storage', (e) => { if (e.key === LANG_KEY || e.key === null) change(saved()).catch(() => {}) })
  if (saved() !== DEFAULT_LANG) await change(saved()).catch(() => {})
}

// -> true, o false si no se pudo descargar (se queda el idioma que había)
export async function setLang(id) {
  if (!isLang(id)) return false
  try { await change(id) } catch { return false }
  try { localStorage.setItem(LANG_KEY, id) } catch {}
  return true
}

export const LANG_OPTIONS = Object.entries(LANGS).map(([id, l]) => [id, l.name]) // cada idioma, en su propio nombre
export const useLang = () => useSyncExternalStore((fn) => { subs.add(fn); return () => subs.delete(fn) }, langOf, () => DEFAULT_LANG)

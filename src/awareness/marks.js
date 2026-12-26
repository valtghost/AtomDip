// El detonante que se anotó en un gasto o en un insumo. Va aparte del movimiento, en su propia clave y solo en este navegador: así no entra en la nube,
// los respaldos, el perfil público ni en lo que lee Dipas. «Empezar de 0» y quitar los datos de una cuenta lo borran (cloud/local.js).
import { TRIGGER_IDS } from './triggers.js'

export const MARKS_KEY = 'atomdip:awareness:v1' // { 'expense:<id>' | 'food:<id>': detonante }, lo último al final
export const MAX_MARKS = 300

function read(store) {
  try {
    const raw = JSON.parse(store.getItem(MARKS_KEY))
    return Object.fromEntries(Object.entries(raw || {}).filter(([k, v]) => /^(?:expense|food):./.test(k) && TRIGGER_IDS.includes(v)))
  } catch { return {} }
}

export const markOf = (kind, id, store = globalThis.localStorage) => (id && read(store)[`${kind}:${id}`]) || ''

// trigger '' lo quita. alive: ids de ese tipo que existen; las notas de los ya eliminados se van.
export function setMark(kind, id, trigger, alive, store = globalThis.localStorage) {
  const keep = new Set([...alive, id].map((x) => `${kind}:${x}`))
  const list = Object.entries(read(store)).filter(([k]) => k !== `${kind}:${id}` && (!k.startsWith(`${kind}:`) || keep.has(k)))
  if (TRIGGER_IDS.includes(trigger)) list.push([`${kind}:${id}`, trigger])
  // Sin sitio se pierde la nota, nunca el gasto ni el insumo.
  try { if (list.length) store.setItem(MARKS_KEY, JSON.stringify(Object.fromEntries(list.slice(-MAX_MARKS)))); else store.removeItem(MARKS_KEY) } catch {}
}

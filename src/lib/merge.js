// Unión de dos colecciones { id: elemento } de dos dispositivos, sin preguntar.
// base: { id: marca } de la última versión común (marca = cuándo cambió cada elemento, ver stampOf). Con ella se sabe
// quién lo cambió: solo uno -> manda ese; los dos -> resolve(x, y) devuelve [[id, elemento], …] y no pierde nada.
// Lo que falta en un lado solo se borra si el otro no lo tocó desde entonces: editar gana a borrar.
import { stable } from './digest.js'

export function mergeById(a, b, base = {}, stampOf, resolve) {
  const out = new Map()
  const was = (id) => (Object.hasOwn(base, id) ? base[id] : undefined)
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const [x, y] = [Object.hasOwn(a, id) ? a[id] : null, Object.hasOwn(b, id) ? b[id] : null]
    if (!x || !y) {
      if (stampOf(x || y) !== was(id)) out.set(id, x || y)
    } else if (stable(x) === stable(y) || stampOf(y) === was(id)) out.set(id, x)
    else if (stampOf(x) === was(id)) out.set(id, y)
    else for (const [k, v] of resolve(x, y, id)) out.set(k, v)
  }
  return Object.fromEntries(out)
}
export const stampsOf = (map, stampOf) => Object.fromEntries(Object.entries(map).map(([id, x]) => [id, stampOf(x)]))

// Lógica del selector propio (components/Select.jsx): teclado, búsqueda al teclear y colocación de la lista. Sin DOM.
import { fold } from './advice.js'

const PAGE = 10
export const MAX_LIST = 320 // alto máximo de la lista, en px
const GAP = 4
const EDGE = 8

// Índice al que lleva una tecla con la lista abierta, o null si esa tecla no mueve.
export function moveIndex(key, i, n) {
  const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: n - 1, PageDown: i + PAGE, PageUp: i - PAGE }[key]
  return to === undefined ? null : Math.max(0, Math.min(n - 1, to))
}

// Escribir busca por el principio de la opción, sin tildes ni mayúsculas. Repetir una letra pasa a la siguiente que empieza igual.
// -> índice, o -1
export function typeahead(labels, text, from = -1) {
  const q = fold(text)
  if (!q.trim()) return -1
  const list = labels.map((l) => fold(String(l)))
  const next = (s, start) => { for (let k = 0; k < list.length; k++) { const i = (start + k) % list.length; if (list[i].startsWith(s)) return i } return -1 }
  const exact = next(q, q.length > 1 ? Math.max(0, from) : from + 1)
  return exact >= 0 || new Set(q).size > 1 ? exact : next(q[0], from + 1)
}

// Dónde va la lista: debajo del campo, o encima si abajo no cabe y arriba hay más sitio; siempre dentro de la pantalla.
// field: { left, top, bottom, width } · size: { width, height } de la lista a su tamaño natural · view: { width, height }
export function placeList(field, size, view) {
  const [below, above] = [view.height - field.bottom - GAP - EDGE, field.top - GAP - EDGE]
  const want = Math.min(size.height, MAX_LIST)
  const up = want > below && above > below
  const width = Math.min(Math.max(size.width, field.width), view.width - 2 * EDGE)
  const left = Math.max(EDGE, Math.min(field.left, view.width - EDGE - width))
  return { left, width, maxHeight: Math.max(80, Math.min(MAX_LIST, up ? above : below)), ...(up ? { bottom: view.height - field.top + GAP } : { top: field.bottom + GAP }) }
}

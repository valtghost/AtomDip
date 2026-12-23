// Etiquetas de los gastos (lógica pura). Son texto libre y opcional: la primera vez que se escribe una se
// guarda sola en `finance.tags` ({ name, block }) para sugerirla después. "comida" y "Comida" son la misma.
export const MAX_TAG = 40

export const cleanTag = (s) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, MAX_TAG).trim() : '')
export const tagKey = (s) => String(s || '').toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()

// Lista de etiquetas sin repetir. add(nombre, bloque) -> el nombre como ya estaba guardado ('' si no hay).
export function mergeTags(initial = []) {
  const map = new Map()
  const add = (name, block) => {
    const tag = cleanTag(name)
    if (!tag) return ''
    const k = tagKey(tag)
    if (!map.has(k)) map.set(k, { name: tag, block })
    return map.get(k).name
  }
  for (const t of initial) add(t.name, t.block)
  return { add, get list() { return [...map.values()] } }
}

const uses = (state, name) => [...state.expenses, ...state.fixedExpenses].some((x) => tagKey(x.tag) === tagKey(name))

// Guarda un gasto o gasto fijo ya con su etiqueta anotada. `apply(state, item)` hace el alta o el cambio.
// Al corregir la etiqueta de un gasto, la anterior se olvida si nadie más la usa (p. ej. un error al escribir).
export function saveTagged(state, item, prev, apply) {
  if (prev && item.tag === undefined) item = { ...item, tag: prev.tag, block: item.block || prev.block }
  const tags = mergeTags(state.tags)
  const tag = tags.add(item.tag, item.block)
  const next = apply({ ...state, tags: tags.list.map((t) => (tag && t.name === tag ? { ...t, block: item.block } : t)) }, { ...item, tag })
  if (!prev?.tag || tagKey(prev.tag) === tagKey(tag) || uses(next, prev.tag)) return next
  return { ...next, tags: next.tags.filter((t) => tagKey(t.name) !== tagKey(prev.tag)) }
}

// Etiquetas para sugerir: las que empiezan (y luego las que contienen) lo escrito; antes las del bloque
// elegido, y dentro de cada grupo las más usadas.
export function suggestTags(state, { query = '', block = '', limit = 8 } = {}) {
  const q = tagKey(query)
  const count = new Map()
  for (const e of state.expenses) if (e.tag) count.set(tagKey(e.tag), (count.get(tagKey(e.tag)) || 0) + (e.block === block ? 1000 : 1))
  const rank = (t) => (q && !tagKey(t.name).startsWith(q) ? 0 : 1e9) + (t.block === block ? 1e8 : 0) + (count.get(tagKey(t.name)) || 0)
  return state.tags.filter((t) => tagKey(t.name).includes(q) && tagKey(t.name) !== q).sort((a, b) => rank(b) - rank(a)).slice(0, limit).map((t) => t.name)
}

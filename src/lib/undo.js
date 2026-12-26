// Deshacer lo que Dipas hizo sin confirmar. Se compara lo guardado antes y después de la acción y se anota SOLO lo que cambió, elemento por elemento.
// Al deshacer, cada elemento vuelve a como estaba si sigue igual que lo dejó Dipas; si algo cambió después, no se toca nada y se explica.
//
// Vive en su propia clave (UNDO_KEY): nunca en la conversación, la nube ni los respaldos. Vale el mismo día: al siguiente, lo de ayer ya es
// de solo lectura. Lo restaurado lleva una marca de tiempo nueva para que la sincronización no devuelva lo deshecho.
import { validateDebts } from './debts.js'
import { validateFinance } from './finance.js'
import { FINANCE_KEY } from './financeStorage.js'
import { validateFood } from './food.js'
import { validateGoals } from './goals.js'
import { validateInvestments } from './investments.js'
import { DEBTS_KEY, FOOD_KEY, GOALS_KEY, INVESTMENTS_KEY } from './section.js'
import { HABITS_KEY, validateData } from './useStore.js'
import { tr } from './i18n.js'
import { MAX_MESSAGES, UNDO_KEY } from './dipas/history.js'

const SECTIONS = { [HABITS_KEY]: validateData, [FINANCE_KEY]: validateFinance, [GOALS_KEY]: validateGoals, [INVESTMENTS_KEY]: validateInvestments, [DEBTS_KEY]: validateDebts, [FOOD_KEY]: validateFood }
const STAMPS = new Set(['at', 'coreAt', 'statusAt'])

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x)
const idOf = (x) => (isObj(x) && typeof (x.id ?? x.name) === 'string' ? `${x.id ?? x.name}${x.to ? `@${x.to}` : ''}` : null)
// ¿Lista de elementos con id propio? (las etiquetas se distinguen por su nombre)
const isList = (x) => Array.isArray(x) && x.every((i) => idOf(i)) && new Set(x.map(idOf)).size === x.length
// Orden de claves fijo y sin lo que cambia solo: hasta cuándo se revisó un pago fijo.
const text = (x) => JSON.stringify(x, (k, v) => (k === 'lastProcessed' ? undefined : isObj(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v))
const equal = (a, b) => text(a) === text(b)

// -> [{ path: ['habits', '#id'], before?, after?, i }] («#»: elemento de una lista)
function diff(a, b, path = []) {
  if (equal(a, b)) return []
  const list = (x, y) => isList(x) && (x.length ? y === undefined || isList(y) : isList(y) && y.length > 0)
  if (list(a, b) || list(b, a)) {
    const [x, y] = [a || [], b || []]
    const ids = new Set([...x, ...y].map(idOf))
    return [...ids].flatMap((id) => {
      const [p, q] = [x.find((i) => idOf(i) === id), y.find((i) => idOf(i) === id)]
      return equal(p, q) ? [] : [{ path: [...path, `#${id}`], before: p, after: q, i: x.indexOf(p) }]
    })
  }
  const day = path[0] === 'days' && path.length === 2 // un día de Alimentación: insumo a insumo
  if ((isObj(a) || (day && !a)) && isObj(b)) {
    return [...new Set([...Object.keys(a || {}), ...Object.keys(b)])].filter((k) => !STAMPS.has(k) && !(day && k === 'target' && !a)).flatMap((k) => diff(a?.[k], b[k], [...path, k]))
  }
  return [{ path, before: a, after: b }]
}

const read = (store, key) => { try { return JSON.parse(store.getItem(key)) || {} } catch { return {} } }
export const snapshot = (store = localStorage) => Object.fromEntries(Object.keys(SECTIONS).map((k) => [k, read(store, k)]))
const changesOf = (before, after) => Object.keys(SECTIONS).flatMap((key) => diff(before[key], after[key]).map((c) => ({ key, ...c })))

const load = (store) => { const x = read(store, UNDO_KEY); return isObj(x) ? x : {} }
// Anota lo que cambió. -> true si se podrá deshacer
export function remember(id, before, { today, now = Date.now(), timer = '', store = localStorage } = {}) {
  const changes = changesOf(before, snapshot(store))
  if (!changes.length) return false
  const kept = Object.entries(load(store)).filter(([, r]) => r?.day === today).slice(-MAX_MESSAGES)
  try { store.setItem(UNDO_KEY, JSON.stringify({ ...Object.fromEntries(kept), [id]: { day: today, at: now, changes, ...(timer ? { timer } : {}) } })) } catch { return false }
  return true
}
export const canUndo = (id, today, store = localStorage) => load(store)[id]?.day === today

const sealed = (x, prev, now) => (isObj(x) ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, STAMPS.has(k) && Number.isFinite(v) ? Math.max(now, (prev?.[k] || 0) + 1) : v])) : x)

// Cambia un elemento dentro de una copia. Lanza si ya no es el que dejó Dipas.
function put(root, { path, before, after, i }, now) {
  let at = root
  for (const k of path.slice(0, -1)) { at = at[k] ??= path.at(-1).startsWith('#') && k === path.at(-2) ? [] : {} }
  if (Number.isFinite(at.at)) at.at = Math.max(now, at.at + 1)
  const last = path.at(-1)
  const n = last.startsWith('#') ? at.findIndex((x) => idOf(x) === last.slice(1)) : -1
  const current = last.startsWith('#') ? at[n] : at[last]
  if (!equal(current, after)) throw new Error('changed')
  const value = sealed(before, current, now)
  if (n >= 0) at.splice(n, 1, ...(before === undefined ? [] : [value]))
  else if (last.startsWith('#')) at.splice(i >= 0 ? i : at.length, 0, value)
  else if (before === undefined) delete at[last]
  else at[last] = value
}

// Deja todo como estaba, o no toca nada. -> { ok, timer, gone: ids que ya no existen } | { ok: false, error }
export function undo(id, { today, now = Date.now(), store = localStorage, tell = announce } = {}) {
  const rec = load(store)[id]
  if (!rec) return { ok: false, error: tr('Esto ya no se puede deshacer.') }
  if (rec.day !== today) return { ok: false, error: tr('Solo se puede deshacer el mismo día.') }
  const later = { ok: false, error: tr('No se puede deshacer: eso cambió después. Corrígelo a mano.') }
  const next = {}
  const gone = []
  try {
    for (const c of rec.changes) {
      const root = (next[c.key] ||= structuredClone(read(store, c.key)))
      if (c.path[0] === 'tags' && c.before === undefined) { // etiqueta nueva: se queda si algo más ya la usa
        const name = c.after?.name
        const used = ['expenses', 'fixedExpenses'].some((l) => root[l]?.some((x) => x.tag === name && !rec.changes.some((o) => o.path[0] === l && o.path[1] === `#${idOf(x)}`)))
        if (!used && root.tags) root.tags = root.tags.filter((t) => t.name !== name)
        continue
      }
      put(root, c, now)
      if (c.before === undefined && c.after?.id && c.path.at(-1) === `#${c.after.id}`) gone.push(c.after.id)
    }
  } catch { return later }
  const f = next[FINANCE_KEY]
  if (f) { // cargos que ese pago fijo generó desde entonces
    const rules = new Set(rec.changes.filter((c) => /^fixed(?:Incomes|Expenses)$/.test(c.path[0])).map((c) => c.path[1].slice(1)))
    for (const l of ['incomes', 'expenses']) if (rules.size && f[l]) f[l] = f[l].filter((x) => !(rules.has(x.ruleId) && x.createdAt >= rec.at))
  }
  const food = next[FOOD_KEY]
  for (const [k, d] of Object.entries(food?.days || {})) if (!d.items?.length) delete food.days[k]
  const old = {}
  const out = {}
  try {
    for (const key of Object.keys(next)) { old[key] = store.getItem(key); out[key] = JSON.stringify(SECTIONS[key](next[key])) } // las marcas de un hábito quitado se van con él
    const rest = Object.keys(SECTIONS).map((k) => out[k] ?? store.getItem(k) ?? '').join('')
    if (gone.some((x) => rest.includes(JSON.stringify(x)))) return { ok: false, error: tr('No se puede deshacer: algo que hiciste después depende de esto. Quítalo a mano.') }
  } catch { return later }
  try {
    for (const key in out) store.setItem(key, out[key])
  } catch {
    for (const key in old) try { if (old[key] === null) store.removeItem(key); else store.setItem(key, old[key]) } catch {}
    return { ok: false, error: tr('No se pudo guardar: el almacenamiento del navegador está lleno o bloqueado.') }
  }
  const { [id]: _done, ...left } = load(store)
  try { store.setItem(UNDO_KEY, JSON.stringify(left)) } catch {}
  for (const key in out) tell(key, out[key])
  return { ok: true, timer: rec.timer || '', gone }
}

// Los datos en pantalla se vuelven a leer por la misma vía que cuando los cambia otra pestaña.
function announce(key, newValue) { window.dispatchEvent(new StorageEvent('storage', { key, newValue })) }

// Dónde se guardan las Finanzas en este navegador y paso del formato antiguo (con categorías) al actual.
//
// La clave antigua no se toca al migrar: queda como copia recuperable (Ajustes) y evita que una pestaña
// abierta con la versión anterior sobrescriba los datos nuevos. Lo que esa pestaña registre después se
// recoge aquí (absorbLate).
import { validateFinance } from './finance.js'

export const FINANCE_KEY = 'atomdip:finance:v2'
export const LEGACY_KEY = 'atomdip:finance:v1'
const MARK_KEY = 'atomdip:finance:migrated' // hasta cuándo (ms) está recogido lo de la clave antigua

const LISTS = ['expenses', 'extras', 'fixedIncomes', 'fixedExpenses']

function absorbLate(state, store) {
  try {
    const mark = Number(store.getItem(MARK_KEY))
    const raw = mark > 0 && store.getItem(LEGACY_KEY)
    if (!raw) return state
    const old = validateFinance(JSON.parse(raw))
    const out = { ...state }
    let last = mark
    for (const list of LISTS) {
      const known = new Set(state[list].map((x) => x.id))
      const late = old[list].filter((x) => !x.ruleId && x.createdAt > mark && !known.has(x.id))
      if (!late.length) continue
      out[list] = [...state[list], ...late]
      last = Math.max(last, ...late.map((x) => x.createdAt))
    }
    if (last === mark) return state
    const next = validateFinance(out) // anota las etiquetas
    store.setItem(FINANCE_KEY, JSON.stringify(next))
    store.setItem(MARK_KEY, String(last))
    return next
  } catch {
    return state
  }
}

// -> finanzas validadas o null si no hay. Lanza Error si lo guardado no se puede leer.
export function loadFinance(store = localStorage) {
  const raw = store.getItem(FINANCE_KEY)
  if (raw) return absorbLate(validateFinance(JSON.parse(raw)), store)
  const legacy = store.getItem(LEGACY_KEY)
  return legacy ? validateFinance(JSON.parse(legacy)) : null
}

// Sin espacio para las dos versiones, se cede la copia antigua (su contenido ya está en la nueva).
export function saveFinance(state, store = localStorage) {
  const text = JSON.stringify(state)
  const legacy = store.getItem(LEGACY_KEY)
  try {
    if (legacy && !store.getItem(MARK_KEY)) store.setItem(MARK_KEY, String(Date.now()))
    store.setItem(FINANCE_KEY, text)
  } catch (e) {
    if (!legacy) throw e
    store.removeItem(LEGACY_KEY)
    try { store.setItem(FINANCE_KEY, text) } catch (again) { store.setItem(LEGACY_KEY, legacy); throw again }
  }
}

export const legacyFinance = (store = localStorage) => { try { return store.getItem(LEGACY_KEY) } catch { return null } }
export function forgetLegacy(store = localStorage) {
  store.removeItem(LEGACY_KEY)
  store.removeItem(MARK_KEY)
}

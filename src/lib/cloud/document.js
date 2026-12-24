// Documento que se sincroniza (lógica pura). Es una LISTA BLANCA: solo sale de aquí lo que se nombra
// abajo, en cinco secciones:
//   habits:  { habits, completions, archive?, slips? }   finance: Finanzas completas   dipas: { provider, models, messages }
//   look: base clara u oscura, familia, tema y cuándo se eligieron (gana lo último, sin preguntar)
//   stats: día de cierre, cierres mensuales (de Hábitos y de Finanzas) y racha máxima (se unen solas, ver mergeStats)
// Nunca salen: claves de IA, la aceptación del Gemini compartido (es por navegador), la cuenta en curso
// de los temporizadores, ni la sesión de Supabase.
//
// SCHEMA: subirlo SIEMPRE que se añada o cambie un campo. Una app con un número menor deja de
// sincronizar (no podría conservar lo que no conoce) hasta que se actualice.
import { validateData } from '../useStore.js'
import { DEFAULT_CURRENCY, defaultFinance, validateFinance } from '../finance.js'
import { sanitizeDipas } from '../dipas/history.js'
import { redactKeys } from '../dipas/providers/config.js'
import { allRules, nextKey, occurrenceKey, occurrencesBetween } from '../recurrence.js'
import { isDefaultSplit } from '../budgetSplit.js'
import { isFolder } from '../folders.js'
import { defaultStats, validateStats } from '../stats.js'
import { defaultLook, validateLook } from '../look.js'

// 1: con categorías · 2: bloque + etiqueta (los documentos 1 se migran al leerlos) · 3: estadísticas · 4: versiones
// pasadas de los hábitos (archive, since) · 5: hábitos a dejar o moderar (habitKind, slips) y cierres de Finanzas
// 6: hora (time) en hábitos, carpetas y subtareas · 7: apariencia (look)
// 8: apariencia con base (baseMode) y familias de temas (neonMode, themeId)
// 9: mensajes de Dipas dictados o con foto (attach) y dudas de lectura en sus tarjetas
export const SCHEMA = 9
export const MAX_BYTES = 3_000_000
export const SECTIONS = ['habits', 'finance', 'dipas', 'stats', 'look']
export const SECTION_LABEL = { habits: 'Hábitos', finance: 'Finanzas', dipas: 'Dipas', stats: 'Estadísticas', look: 'Apariencia' }

// Red de seguridad: una clave escrita en cualquier texto (p. ej. el nombre de un hábito) se oculta.
function redact(x, secrets) {
  if (typeof x === 'string') return secrets.reduce((s, k) => s.split(k).join('[clave oculta]'), redactKeys(x))
  if (Array.isArray(x)) return x.map((v) => redact(v, secrets))
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, redact(v, secrets)]))
  return x
}

// raw: { habits: { habits, completions }, finance, dipas: { settings, messages }, stats, look } (null = sin datos).
// Pasa por la misma validación que un respaldo.
export function buildDoc(raw) {
  const habits = validateData(raw.habits || { habits: [] })
  const finance = validateFinance(raw.finance || defaultFinance())
  const { settings, messages } = sanitizeDipas(raw.dipas || {})
  const secrets = Object.values(settings.keys).filter(Boolean)
  return redact({ habits, finance, dipas: { provider: settings.provider, models: settings.models, messages }, stats: validateStats(raw.stats), look: validateLook(raw.look) }, secrets)
}

export const toRow = (doc) => ({ app: 'atomdip', ...doc })

// Última comprobación antes de subir: exactamente los campos de la lista blanca, válidos y sin claves.
// Devuelve la fila o lanza Error.
const SHAPE = { habits: ['habits', 'completions', 'archive', 'slips'], finance: Object.keys(defaultFinance()), dipas: ['provider', 'models', 'messages'], stats: [...Object.keys(defaultStats()), 'financeClosings'], look: Object.keys(defaultLook()) }
const only = (x, keys) => x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).every((k) => keys.includes(k))
export function checkedRow(doc) {
  const row = toRow(doc)
  if (!only(row, ['app', ...SECTIONS]) || !SECTIONS.every((s) => only(row[s], SHAPE[s]))) throw new Error('Documento con campos inesperados.')
  parseRow(row)
  if (JSON.stringify(redact(row, [])) !== JSON.stringify(row)) throw new Error('Documento con una clave.')
  return row
}

// Lee lo descargado. Lanza Error si no sirve.
export function parseRow(data) {
  if (!data || typeof data !== 'object' || data.app !== 'atomdip' || !data.habits || !data.finance || !data.dipas) throw new Error('Los datos de la nube no tienen el formato de AtomDip.')
  const { provider, models, messages } = data.dipas
  return buildDoc({ habits: data.habits, finance: data.finance, dipas: { settings: { v: 3, provider, models }, messages }, stats: data.stats, look: data.look })
}

export const emptyDoc = () => buildDoc({})

// ---------- Comparación ----------

// JSON con las claves ordenadas (jsonb no conserva el orden).
const stable = (x) => (Array.isArray(x) ? `[${x.map(stable).join()}]` : x && typeof x === 'object' ? `{${Object.keys(x).sort().filter((k) => x[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable(x[k])}`).join()}}` : JSON.stringify(x))

// Hash de 53 bits (cyrb53). Solo detecta cambios; no protege nada.
function hash(s) {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return `${s.length.toString(36)}-${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`
}

// Última fecha procesada de cada ingreso/gasto fijo.
export const processedOf = (doc) => Object.fromEntries(allRules(doc.finance).map((r) => [r.id, r.lastProcessed || '']))

// Los movimientos automáticos los genera cada dispositivo por su cuenta: solos no son un cambio del
// usuario ni un conflicto. Respecto a `processed` (hasta dónde llegaba la versión común) se ignoran los
// posteriores que siguen tal cual; los editados cuentan, y los que faltan (borrados) dejan una marca.
function financeView(f, processed) {
  const rules = new Map(allRules(f).map((r) => [r.id, r]))
  const after = (m) => m.ruleId in processed && m.occurrence > processed[m.ruleId]
  const untouched = (m) => {
    const r = rules.get(m.ruleId)
    return r && m.date === m.occurrence && m.amount === r.amounts[0] && m.description === (r.src.name || 'Ingreso fijo') && ['block', 'tag', 'categoryId'].every((k) => (m[k] ?? r.src[k]) === r.src[k])
  }
  const view = (list) => list.filter((m) => !m.ruleId || !after(m) || !untouched(m))
    .map((m) => { if (!m.ruleId) return stable(m); const { id: _i, createdAt: _c, ...rest } = m; return stable(rest) }).sort()
  const present = new Set([...f.incomes, ...f.expenses].filter((m) => m.ruleId).map((m) => occurrenceKey(m.ruleId, m.occurrence)))
  const missing = []
  for (const r of rules.values()) {
    if (!(r.id in processed) || !r.lastProcessed) continue
    const from = processed[r.id] ? nextKey(processed[r.id]) : r.startDate
    for (const o of occurrencesBetween(r.days, r.amounts, from > r.startDate ? from : r.startDate, r.lastProcessed)) {
      const k = occurrenceKey(r.id, o.date)
      if (!present.has(k)) missing.push(k)
    }
  }
  const noDates = (list) => list.map(({ lastProcessed: _l, ...r }) => r)
  return { ...f, incomes: view(f.incomes), expenses: view(f.expenses), fixedIncomes: noDates(f.fixedIncomes), fixedExpenses: noDates(f.fixedExpenses), missing }
}

export function fingerprint(doc, processed = processedOf(doc)) {
  return { habits: hash(stable(doc.habits)), finance: hash(stable(financeView(doc.finance, processed))), dipas: hash(stable(doc.dipas)), stats: hash(stable(doc.stats)), look: hash(stable(doc.look)) }
}

// Secciones que cambiaron respecto a una versión común { prints, processed }.
export function changedSections(doc, base) {
  const now = fingerprint(doc, base.processed)
  // Una versión común anterior a las estadísticas (o a la apariencia) no las tenía: es lo mismo que tenerlas sin tocar.
  const untouched = { stats: defaultStats, look: defaultLook }
  return SECTIONS.filter((s) => now[s] !== (base.prints[s] ?? (untouched[s] ? hash(stable(untouched[s]())) : undefined)))
}

// Ficha escrita por una versión con categorías: si las finanzas antiguas (raw) no habían cambiado desde esa
// versión común, su huella pasa a ser la de esas mismas finanzas migradas. Así migrar no cuenta como un
// cambio del usuario ni provoca un conflicto con otro dispositivo.
export function rebaseMeta(meta, raw) {
  const print = (f) => hash(stable(financeView(f, meta.processed)))
  try {
    if (print(raw) !== meta.prints.finance) return meta
    return { ...meta, prints: { ...meta.prints, finance: print(buildDoc({ finance: raw }).finance) } }
  } catch {
    return meta
  }
}

// Lo mismo con la apariencia guardada antes de la 8 ({ theme, neon, at }): traducirla no es una elección nueva.
// El modo claro de antes, que no se subía, sí queda pendiente de subir.
export function rebaseLook(meta, raw) {
  const before = raw ?? { theme: 'cyber-cyan', neon: true, at: 0 }
  if (meta.prints.look !== hash(stable(before))) return meta
  return { ...meta, prints: { ...meta.prints, look: hash(stable(validateLook(before))) } }
}

export const baseOf = (doc) => ({ prints: fingerprint(doc), processed: processedOf(doc) })
export const differing = (a, b) => changedSections(a, baseOf(b))

// ---------- Resumen ----------

export function summarize(doc) {
  const f = doc.finance
  const folders = doc.habits.habits.filter(isFolder).length
  return {
    habits: doc.habits.habits.length - folders,
    folders,
    rules: f.fixedIncomes.length + f.fixedExpenses.length,
    movements: f.incomes.length + f.expenses.length + f.extras.length,
    messages: doc.dipas.messages.length,
    closings: Object.keys(doc.stats?.closings || {}).length + Object.keys(doc.stats?.financeClosings || {}).length, // las copias antiguas no traen estadísticas
  }
}

// Sin nada que el usuario haya creado (los ajustes de Dipas y la apariencia por sí solos no cuentan). MXN era la moneda
// inicial de las versiones anteriores.
export function isEmptyDoc(doc) {
  const f = doc.finance
  return !Object.values(summarize(doc)).some(Boolean) && !doc.habits.archive?.length && ['MXN', DEFAULT_CURRENCY].includes(f.currency) && f.period === 'monthly' && isDefaultSplit(f.budgetSplit) && !f.tags.length
}

export function summaryText(s) {
  const n = (count, one, many) => count > 0 && `${count} ${count === 1 ? one : many}`
  return [n(s.habits, 'hábito', 'hábitos'), n(s.folders, 'carpeta', 'carpetas'), n(s.rules, 'ingreso o gasto fijo', 'ingresos y gastos fijos'), n(s.movements, 'movimiento', 'movimientos'), n(s.messages, 'mensaje de Dipas', 'mensajes de Dipas'), n(s.closings, 'cierre mensual', 'cierres mensuales')].filter(Boolean).join(' · ') || 'Sin datos'
}

// Documento que se sincroniza (lógica pura). Es una LISTA BLANCA: solo sale de aquí lo que se nombra
// abajo, en trece secciones:
//   habits:  { habits, completions, archive?, slips?, purged? }   finance: Finanzas completas   dipas: { provider, models, messages }
//   look: base clara u oscura, familia, tema, tarjeta diaria y cuándo se eligieron (gana lo último, sin preguntar); temas propios (se unen)
//   stats: día de cierre, cierres mensuales (de Hábitos y de Finanzas) y racha máxima (se unen solas, ver mergeStats)
//   goals: metas · notes: notas y diario (sin cifrar) · years: resúmenes anuales · investments: inversiones · debts: deudas ·
//   profile: foto, cómo quiere que lo llamen, insignias ganadas, XP consolidada y días con temporizador, país y zona horaria · food: alimentación (sin cifrar) ·
//   sleep: sueño y alarmas (sin cifrar).
//   También se unen solas.
// Nunca salen: claves de IA, la aceptación del Gemini compartido (es por navegador), la cuenta en curso
// de los temporizadores, la sesión de Supabase, los precios y tipos de mercado guardados ni la clave de Twelve Data (prices.js).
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
import { digestOf, hash, stable } from '../digest.js'
import { defaultGoals, goalStamp, validateGoals } from '../goals.js'
import { defaultInvestments, investmentStamp, validateInvestments } from '../investments.js'
import { debtStamp, defaultDebts, validateDebts } from '../debts.js'
import { stampsOf } from '../merge.js'
import { defaultNotes, noteStamps, validateNotes } from '../notes.js'
import { purgedOf } from '../purge.js'
import { defaultYears, validateYears } from '../years.js'
import { defaultProfile, validateProfile } from '../profile.js'
import { defaultFood, foodStamps, validateFood } from '../food.js'
import { defaultSleep, sleepStamps, validateSleep } from '../../sleep/sleep.js'
import { epochOf } from '../epoch.js'
import { tr, trn } from '../i18n.js'

// 1: con categorías · 2: bloque + etiqueta (los documentos 1 se migran al leerlos) · 3: estadísticas · 4: versiones
// pasadas de los hábitos (archive, since) · 5: hábitos a dejar o moderar (habitKind, slips) y cierres de Finanzas
// 6: hora (time) en hábitos, carpetas y subtareas · 7: apariencia (look)
// 8: apariencia con base (baseMode) y familias de temas (neonMode, themeId)
// 9: mensajes de Dipas dictados o con foto (attach) y dudas de lectura en sus tarjetas
// 10: metas, notas y diario, resúmenes anuales, año reabierto (open) o borrado (purged), otras monedas (fx, rates,
//     currencySet), suscripciones (sub) y metas y consejos en los cierres
// 11: inversiones, ingresos extra vinculados a una (investmentId) y sus retornos en la marca de un año borrado
// 12: perfil (profile) y las rachas de la marca de un año borrado (runs, clean, run)
// 13: nombre en el perfil (name) y las insignias de deportes, hobbys y estudio
// 14: deudas (debts), gastos que son un abono (debtId), su resumen en la marca de un año borrado (payments) y lo pagado en deudas en cierres
//     y resúmenes anuales
// 15: precio por unidad al comprar en las inversiones (buyUnitPrice)
// 16: en los gastos de Ahorro / Inversión, si fue ahorro o inversión (subtype) y a qué meta (goalId) o inversión (investmentId)
//     se vincula; también en la marca de un año borrado (saved)
// 17: marca de corte de «Empezar de 0» en el perfil (reset). Una app anterior la perdería y volvería a subir lo borrado: por eso se detiene.
// 18: alimentación (food): objetivo, datos base e insumos de cada día
// 19: ajustes de la pirámide en Finanzas (pyramid), destino «Fondo de emergencia» en un ahorro (fund), inversión en lo resumido de un año
//     borrado (saved) y tarjeta diaria activada o no, en la apariencia (daily)
// 20: temas propios y paletas adicionales en la apariencia (themes, themeId)
// 21: sueño y alarmas (sleep), y país y zona horaria en el perfil (region)
// 22: día del Calendario al que pertenece una nota (day)
// 23: tarjetas de Dipas hechas sin confirmar o deshechas (direct, turn, why, status 'undone'), las de inversiones, suscripciones y metas (invest,
//     sub, goalset) y mensajes con texto pegado (pasted)
export const SCHEMA = 23
export const MAX_BYTES = 3_000_000
export const SECTIONS = ['habits', 'finance', 'dipas', 'stats', 'look', 'goals', 'notes', 'years', 'investments', 'debts', 'profile', 'food', 'sleep']
export const SECTION_LABEL = { get habits() { return tr('Hábitos') }, get finance() { return tr('Finanzas') }, dipas: 'Dipas', get stats() { return tr('Estadísticas') }, get look() { return tr('Apariencia') }, get goals() { return tr('Metas') }, get notes() { return tr('Notas y diario') }, get years() { return tr('Resúmenes anuales') }, get investments() { return tr('Inversiones') }, get debts() { return tr('Deudas') }, get profile() { return tr('Perfil') }, get food() { return tr('Alimentación') }, get sleep() { return tr('Sueño y alarmas') } }

// Postgres (jsonb) rechaza el carácter nulo y los emojis cortados por la mitad (al limitar un texto): uno solo dejaría
// la cuenta sin sincronizar.
const wellFormed = (s) => s.replace(/\0/g, '').replace(/\p{Surrogate}/gu, '\ufffd')
// Red de seguridad: una clave escrita en cualquier texto (p. ej. el nombre de un hábito) se oculta.
function redact(x, secrets) {
  if (typeof x === 'string') return secrets.reduce((s, k) => s.split(k).join('[clave oculta]'), redactKeys(wellFormed(x)))
  if (Array.isArray(x)) return x.map((v) => redact(v, secrets))
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [wellFormed(k), redact(v, secrets)]))
  return x
}

// raw: { habits: { habits, completions }, finance, dipas: { settings, messages }, stats, look, goals, notes, years, investments, debts, profile, food, sleep } (null = sin datos).
// Pasa por la misma validación que un respaldo.
export function buildDoc(raw) {
  const habits = validateData(raw.habits || { habits: [] })
  const finance = validateFinance(raw.finance || defaultFinance())
  const { settings, messages } = sanitizeDipas(raw.dipas || {})
  const secrets = Object.values(settings.keys).filter(Boolean)
  // Buscar claves dentro de la foto (base64) podría dañarla: del perfil solo se mira su único texto, el nombre (cleanName ya quita las de
  // formato conocido).
  const profile = validateProfile(raw.profile)
  if (secrets.some((k) => profile.name?.text.includes(k))) profile.name.text = ''
  return { ...redact({ habits, finance, dipas: { provider: settings.provider, models: settings.models, messages }, stats: validateStats(raw.stats), look: validateLook(raw.look), goals: validateGoals(raw.goals), notes: validateNotes(raw.notes), years: validateYears(raw.years), investments: validateInvestments(raw.investments), debts: validateDebts(raw.debts), food: validateFood(raw.food), sleep: validateSleep(raw.sleep) }, secrets), profile }
}

export const toRow = (doc) => ({ app: 'atomdip', ...doc })

// Última comprobación antes de subir: exactamente los campos de la lista blanca, válidos y sin claves.
// Devuelve la fila o lanza Error.
const SHAPE = { habits: ['habits', 'completions', 'archive', 'slips', 'purged'], finance: [...Object.keys(defaultFinance()), 'currencySet', 'rates', 'pyramid', 'purged'], dipas: ['provider', 'models', 'messages'], stats: [...Object.keys(defaultStats()), 'financeClosings'], look: [...Object.keys(defaultLook()), 'daily', 'themes'], goals: Object.keys(defaultGoals()), notes: Object.keys(defaultNotes()), years: [...Object.keys(defaultYears()), 'open', 'seen'], investments: Object.keys(defaultInvestments()), debts: Object.keys(defaultDebts()), profile: [...Object.keys(defaultProfile()), 'photo', 'name', 'region', 'reset'], food: Object.keys(defaultFood()), sleep: Object.keys(defaultSleep()) }
const only = (x, keys) => x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).every((k) => keys.includes(k))
export function checkedRow(doc) {
  const row = toRow(doc)
  if (!only(row, ['app', ...SECTIONS]) || !SECTIONS.every((s) => only(row[s], SHAPE[s]))) throw new Error(tr('Documento con campos inesperados.'))
  parseRow(row)
  const { profile: _p, ...text } = row
  if (JSON.stringify(redact(text, [])) !== JSON.stringify(text)) throw new Error(tr('Documento con una clave.'))
  return row
}

// Lee lo descargado. Lanza Error si no sirve.
export function parseRow(data) {
  if (!data || typeof data !== 'object' || data.app !== 'atomdip' || !data.habits || !data.finance || !data.dipas) throw new Error(tr('Los datos de la nube no tienen el formato de AtomDip.'))
  const { provider, models, messages } = data.dipas
  return buildDoc({ habits: data.habits, finance: data.finance, dipas: { settings: { v: 3, provider, models }, messages }, stats: data.stats, look: data.look, goals: data.goals, notes: data.notes, years: data.years, investments: data.investments, debts: data.debts, profile: data.profile, food: data.food, sleep: data.sleep })
}

export const emptyDoc = () => buildDoc({})

// ---------- Comparación ----------

// Última fecha procesada de cada ingreso/gasto fijo.
export const processedOf = (doc) => Object.fromEntries(allRules(doc.finance).map((r) => [r.id, r.lastProcessed || '']))

// Los movimientos automáticos los genera cada dispositivo por su cuenta: solos no son un cambio del
// usuario ni un conflicto. Respecto a `processed` (hasta dónde llegaba la versión común) se ignoran los
// posteriores que siguen tal cual; los editados cuentan, y los que faltan (borrados) dejan una marca.
function financeView(f, processed) {
  const rules = new Map(allRules(f).map((r) => [r.id, r]))
  const after = (m) => Object.hasOwn(processed, m.ruleId) && m.occurrence > processed[m.ruleId]
  const untouched = (m) => {
    const r = rules.get(m.ruleId)
    return r && !m.debtId && !m.subtype && m.date === m.occurrence && m.amount === r.amounts[0] && m.description === (r.src.name || 'Ingreso fijo') && stable(m.fx || null) === stable(r.src.fx ? { ...r.src.fx, est: true } : null) && ['block', 'tag', 'categoryId'].every((k) => (m[k] ?? r.src[k]) === r.src[k])
  }
  const view = (list) => list.filter((m) => !m.ruleId || !after(m) || !untouched(m))
    .map((m) => { if (!m.ruleId) return stable(m); const { id: _i, createdAt: _c, ...rest } = m; return stable(rest) }).sort()
  const present = new Set([...f.incomes, ...f.expenses].filter((m) => m.ruleId).map((m) => occurrenceKey(m.ruleId, m.occurrence)))
  const missing = []
  for (const r of rules.values()) {
    if (!Object.hasOwn(processed, r.id) || !r.lastProcessed) continue
    const from = [processed[r.id] && nextKey(processed[r.id]), f.purged && nextKey(f.purged.to), r.startDate].reduce((a, b) => (b > a ? b : a), '')
    for (const o of occurrencesBetween(r.days, r.amounts, from, r.lastProcessed, r.month)) {
      const k = occurrenceKey(r.id, o.date)
      if (!present.has(k)) missing.push(k)
    }
  }
  const noDates = (list) => list.map(({ lastProcessed: _l, ...r }) => r)
  return { ...f, incomes: view(f.incomes), expenses: view(f.expenses), fixedIncomes: noDates(f.fixedIncomes), fixedExpenses: noDates(f.fixedExpenses), missing }
}

export function fingerprint(doc, processed = processedOf(doc)) {
  return { ...Object.fromEntries(SECTIONS.map((s) => [s, digestOf(doc[s])])), finance: digestOf(financeView(doc.finance, processed)) }
}

// Secciones que cambiaron respecto a una versión común { prints, processed }.
export function changedSections(doc, base) {
  const now = fingerprint(doc, base.processed)
  // Una versión común anterior a las estadísticas (o a otra sección) no las tenía: es lo mismo que tenerlas sin tocar.
  const untouched = { stats: defaultStats, look: defaultLook, goals: defaultGoals, notes: defaultNotes, years: defaultYears, investments: defaultInvestments, debts: defaultDebts, profile: defaultProfile, food: defaultFood, sleep: defaultSleep }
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

// stamps: cuándo cambió cada meta, nota, entrada del diario, inversión, deuda, insumo, alarma y noche (para unirlas); purged: hasta dónde estaba borrado; epoch:
// cuántas veces se había empezado de 0.
export const baseOf = (doc) => ({ prints: fingerprint(doc), processed: processedOf(doc), stamps: { goals: stampsOf(Object.fromEntries(doc.goals.items.map((g) => [g.id, g])), goalStamp), ...noteStamps(doc.notes), investments: stampsOf(Object.fromEntries(doc.investments.items.map((x) => [x.id, x])), investmentStamp), debts: stampsOf(Object.fromEntries(doc.debts.items.map((x) => [x.id, x])), debtStamp), food: foodStamps(doc.food), sleep: sleepStamps(doc.sleep) }, purged: purgedOf(doc), epoch: epochOf(doc.profile) })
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
    goals: doc.goals?.items.length || 0,
    notes: doc.notes?.notes.length || 0,
    entries: Object.keys(doc.notes?.journal || {}).length,
    years: Object.keys(doc.years?.summaries || {}).length,
    investments: doc.investments?.items.length || 0,
    debts: doc.debts?.items.length || 0,
    badges: Object.keys(doc.profile?.badges || {}).length,
    photo: doc.profile?.photo?.data ? 1 : 0,
    meals: Object.keys(doc.food?.days || {}).length || (doc.food?.base ? 1 : 0), // con solo los datos base ya hay algo que conservar
    nights: Object.keys(doc.sleep?.nights || {}).length,
    alarms: doc.sleep?.alarms.length || 0,
  }
}

// Sin nada que el usuario haya creado (los ajustes de Dipas y la apariencia por sí solos no cuentan). MXN era la moneda
// inicial de las versiones anteriores.
export function isEmptyDoc(doc) {
  const f = doc.finance
  return !Object.values(summarize(doc)).some(Boolean) && !doc.habits.archive?.length && ['MXN', DEFAULT_CURRENCY].includes(f.currency) && f.period === 'monthly' && isDefaultSplit(f.budgetSplit) && !f.tags.length && !f.pyramid?.opening
}

export function summaryText(s) {
  return [s.habits > 0 && trn(s.habits, '{n} hábito', '{n} hábitos'), s.folders > 0 && trn(s.folders, '{n} carpeta', '{n} carpetas'), s.rules > 0 && trn(s.rules, '{n} ingreso o gasto fijo', '{n} ingresos y gastos fijos'), s.movements > 0 && trn(s.movements, '{n} movimiento', '{n} movimientos'), s.messages > 0 && trn(s.messages, '{n} mensaje de Dipas', '{n} mensajes de Dipas'), s.closings > 0 && trn(s.closings, '{n} cierre mensual', '{n} cierres mensuales'), s.goals > 0 && trn(s.goals, '{n} meta', '{n} metas'), s.notes > 0 && trn(s.notes, '{n} nota', '{n} notas'), s.entries > 0 && trn(s.entries, '{n} entrada del diario', '{n} entradas del diario'), s.years > 0 && trn(s.years, '{n} resumen anual', '{n} resúmenes anuales'), s.investments > 0 && trn(s.investments, '{n} inversión', '{n} inversiones'), s.debts > 0 && trn(s.debts, '{n} deuda', '{n} deudas'), s.badges > 0 && trn(s.badges, '{n} insignia', '{n} insignias'), s.meals > 0 && trn(s.meals, '{n} día de alimentación', '{n} días de alimentación'), s.nights > 0 && trn(s.nights, '{n} noche registrada', '{n} noches registradas'), s.alarms > 0 && trn(s.alarms, '{n} alarma', '{n} alarmas'), s.photo > 0 && trn(s.photo, '{n} foto de perfil', '{n} fotos de perfil')].filter(Boolean).join(' · ') || tr('Sin datos')
}

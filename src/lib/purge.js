// BORRAR un año: elimina para siempre su historial operativo, para liberar espacio. Es opcional y solo a petición: lo
// automático es archivar (yearArchive.js), que no borra nada. Única excepción a «lo que pasó no se modifica»
// (timeline.js). Lógica pura sobre el documento { habits, finance, stats, goals, notes,
// years, … }; quien la ejecuta es yearActions.js.
//
// CONDICIONES (todas, comprobadas aquí y no solo en la pantalla):
//   1. Hoy es 6 de enero del año siguiente o después.
//   2. Todos los ciclos que se van a borrar están cerrados, en Hábitos y en Finanzas (o no tienen nota).
//   3. Se entrega el TEXTO del archivo descargado, leído otra vez del disco: solo así se sabe que la descarga existe y
//      está entera. Tiene que contener exactamente todo lo que se va a borrar; si algo cambió después, no sirve.
//   4. El usuario escribió la confirmación («BORRAR 2026»).
// Si falta una, lanza Error y no cambia nada.
//
// SE BORRA, hasta la fecha de corte incluida: marcas de hábitos, recaídas y ocurrencias, eventos de un solo día,
// versiones antiguas de hábitos ya sustituidas, y movimientos (gastos, extras y abonos).
// SE CONSERVA: hábitos y carpetas, ingresos y gastos fijos, suscripciones, etiquetas y porcentajes, cierres mensuales,
// resumen anual, rachas y máximas, metas, notas, diario, alimentación y conversación de Dipas.
//
// CORTE. Es el 31 de diciembre, salvo con día de cierre propio: entonces el ciclo de enero empieza en diciembre y sus
// días se conservan (ver cutsOf en yearArchive.js). Lo que queda se borra con el año siguiente.
//
// QUE NADA CAMBIE. La marca `purged` guarda las rachas (general, limpia, financiera y las de cada hábito) tal como iban al corte, y los
// hábitos cuentan desde el día siguiente (`since`). Lo ahorrado para una meta que aún existe, el fondo de emergencia y lo invertido se resumen en ella (`saved`), y lo que
// devolvió cada inversión y lo abonado a cada deuda, también (`returns`, `payments`).
// Los ciclos cerrados ya no se recalculan.
//
// OTROS DISPOSITIVOS (reconcilePurge, en engine.js). La marca viaja dentro de cada sección, con la huella de lo borrado:
//   - Dispositivo sin cambios propios: recibe el borrado como cualquier cambio.
//   - Con cambios propios y el mismo historial borrado: se borra aquí también y conserva sus cambios.
//   - Con cambios en el año borrado que no estaban en el archivo descargado: no se borran. Se pregunta con qué quedarse.
//   - Se borró sin conexión y la nube tenía cambios de ese año que no se descargaron: el borrado se anula solo.
import { digestOf, stable } from './digest.js'
import { isValidKey } from './dates.js'
import { returnsUpTo } from './investments.js'
import { paymentsUpTo } from './debts.js'
import { validateFinance } from './finance.js'
import { controlStreak, cycleStats, own } from './financeStats.js'
import { periodAt, periodOf, shiftDay, shiftMonth } from './periods.js'
import { resolveGoals, savingsOf } from './goals.js'
import { savingLink } from './marks.js'
import { cutsOf } from './yearArchive.js'
import { cleanStreak, failedDays, isQuit, quitCarry } from './quit.js'
import { habitRuns, periodStats, streaks } from './stats.js'
import { startOf } from './timeline.js'
import { tagKey } from './tags.js'
import { validateData } from './useStore.js'
import { buildSummary, purgeFrom } from './years.js'
import { tr } from './i18n.js'

const UNKNOWN = '2000-01-01' // createdAt que useStore pone cuando falta
const MAX_MONTHS = 600

export const confirmText = (year) => tr('BORRAR {year}', { year })
// Vale la frase que se enseña y, en cualquier idioma, la española.
export const confirms = (year, text) => [confirmText(year), `BORRAR ${year}`].includes(String(text || '').trim())

// ---------- Qué se borra ----------

const isOld = (to) => (v) => (v.freq.type === 'once' ? v.freq.date <= to : !!v.to && v.to <= to)
const upTo = (map = {}, to) => Object.fromEntries(Object.entries(map).filter(([k]) => k <= to))
const after = (map = {}, to) => Object.fromEntries(Object.entries(map).filter(([k]) => k > to))

// Historial de Hábitos hasta `to`, en una forma comparable.
export const habitHistory = (h, to) => ({
  completions: Object.fromEntries(Object.entries(upTo(h.completions, to)).map(([k, l]) => [k, [...l].sort()])), slips: upTo(h.slips, to),
  events: h.habits.filter(isOld(to)).map(stable).sort(), archive: (h.archive || []).filter(isOld(to)).map(stable).sort(),
})
// El de Finanzas. Los automáticos los crea cada dispositivo: su id y su hora de creación no cuentan.
export const financeHistory = (f, to) => Object.fromEntries(['expenses', 'extras', 'incomes'].map((k) => [k, f[k].filter((x) => x.date <= to).map((x) => {
  const { id: _i, createdAt: _c, ...rest } = x
  return stable(x.ruleId ? rest : x)
}).sort()]))

const minKey = (keys) => keys.filter(isValidKey).reduce((a, b) => (!a || b < a ? b : a), '')
const dated = (f) => [...f.expenses, ...f.extras, ...f.incomes].map((x) => x.date)

// Ciclos terminados con nota y sin cerrar que tocan lo que se va a borrar.
function openCycles(first, cut, stats, pctOf) {
  const out = []
  if (!first || first > cut) return out
  for (let m = periodAt(first, stats).month, i = 0; i < MAX_MONTHS; m = shiftMonth(m, 1), i++) {
    const p = periodOf(m, stats)
    if (p.start > cut) break
    if (!stats.closings[m] && pctOf(p) != null) out.push(m)
  }
  return out
}

// Todo lo que la pantalla necesita antes de ofrecerlo. ok: se puede pedir el archivo y la confirmación.
// -> { year, from: 'YYYY-MM-DD', open (ya es la fecha), cut, counts, open cycles: missing: { habits: [mes], finance: [mes] }, empty, ok }
export function purgeStatus(doc, year, today) {
  const { habits: h, finance: f, stats } = doc
  const goals = resolveGoals(doc.goals, f, today)
  const cut = cutsOf(stats, year)
  const old = isOld(cut.habits)
  const counts = {
    marks: Object.values(upTo(h.completions, cut.habits)).reduce((a, l) => a + l.length, 0), slips: Object.values(upTo(h.slips, cut.habits)).reduce((a, d) => a + Object.values(d).reduce((x, n) => x + n, 0), 0),
    events: h.habits.filter(old).length, versions: (h.archive || []).filter(old).length, movements: dated(f).filter((d) => d <= cut.finance).length,
  }
  const versions = [...h.habits, ...(h.archive || [])]
  const first = minKey([...Object.keys(h.completions), ...Object.keys(h.slips || {}), ...versions.map((v) => (v.freq.type === 'once' ? v.freq.date : startOf(v) > UNKNOWN ? startOf(v) : ''))])
  const missing = {
    habits: openCycles(first, cut.habits, stats, (p) => periodStats(h.habits, h.completions, p, today, h.archive, h.slips, { goals, purged: h.purged }).pct),
    finance: openCycles(minKey(dated(f)), cut.finance, own(stats), (p) => cycleStats(f, p, today, goals).pct),
  }
  const from = purgeFrom(year)
  const empty = !Object.values(counts).some(Boolean)
  return { year, from, open: today >= from, cut, counts, missing, empty, ok: today >= from && !empty && !missing.habits.length && !missing.finance.length }
}

// ---------- Borrar en cada sección ----------

// Aplica una marca a Hábitos: quita lo anterior y hace que lo que sigue cuente desde el día siguiente.
export function trimHabits(h, mark) {
  const { to } = mark
  const floor = shiftDay(to, 1)
  const marked = Object.keys(h.completions).some((k) => k <= to)
  const slipped = new Set(Object.values(upTo(h.slips, to)).flatMap(Object.keys))
  const old = isOld(to)
  // Sin fecha de creación conocida se cuenta desde la primera marca: solo se fija si esa ya era del tramo borrado.
  const clamp = (v) => (v.freq.type === 'once' || startOf(v) >= floor || (startOf(v) <= UNKNOWN && !(isQuit(v) ? slipped.has(v.id) : marked)) ? v : { ...v, since: floor })
  const keep = (list) => list.filter((v) => !old(v)).map(clamp)
  return validateData({ habits: keep(h.habits), completions: after(h.completions, to), archive: keep(h.archive || []), slips: after(h.slips, to), purged: mark })
}
const upToMoney = (f, to) => ({ expenses: f.expenses.filter((x) => x.date <= to), extras: f.extras.filter((x) => x.date <= to), incomes: f.incomes.filter((x) => x.date <= to) })
const drop = (f, to) => ({ expenses: f.expenses.filter((x) => x.date > to), extras: f.extras.filter((x) => x.date > to), incomes: f.incomes.filter((x) => x.date > to) })
export const trimFinance = (f, mark) => validateFinance({ ...f, ...drop(f, mark.to), purged: mark })

// ---------- Archivo del año ----------

// Lee el archivo descargado y comprueba que contiene, idéntico, todo lo que se borraría. Lanza Error legible.
// -> { data, finance } validados
export function checkYearFile(text, doc, year) {
  const bad = (m) => new Error(tr('{m} No se borró nada.', { m }))
  let raw
  try { raw = JSON.parse(text) } catch { throw bad(tr('Ese archivo no se puede leer: puede estar incompleto.')) }
  if (!raw || raw.app !== 'atomdip' || raw.annual?.year !== year) throw bad(tr('Ese no es el archivo anual de {year}.', { year }))
  let data
  let finance
  try { data = validateData(raw); finance = validateFinance(raw.finance) } catch { throw bad(tr('El archivo está dañado.')) }
  const cut = cutsOf(doc.stats, year)
  const same = stable(habitHistory(data, cut.habits)) === stable(habitHistory(doc.habits, cut.habits)) && stable(financeHistory(finance, cut.finance)) === stable(financeHistory(doc.finance, cut.finance))
  if (!same) throw bad(tr('Tus datos cambiaron desde que descargaste ese archivo. Descárgalo otra vez y vuelve a elegirlo.'))
  return { data, finance }
}

// ---------- Ejecutar ----------

// file: texto del archivo leído del disco · confirm: lo que escribió el usuario. -> documento nuevo, o Error.
export function purgeYear(doc, { year, today, file, confirm, now = Date.now() }) {
  const s = purgeStatus(doc, year, today)
  if (!s.open) throw new Error(tr('El detalle de {year} se puede borrar desde el 6 de enero de {year2}.', { year, year2: year + 1 }))
  if (s.empty) throw new Error(tr('No queda detalle de {year} que borrar.', { year }))
  if (!s.ok) throw new Error(tr('Antes hay que cerrar todos los meses pendientes, en Hábitos y en Finanzas.'))
  if (!confirms(year, confirm)) throw new Error(tr('Escribe «{year}» para confirmar.', { year: confirmText(year) }))
  checkYearFile(file, doc, year)

  const { habits: h, finance: f, stats, goals } = doc
  const { habits: to, finance: moneyTo } = s.cut
  const at = (d) => periodAt(d, stats)
  // Un resumen por cada año con detalle que se va: el de `year` y los anteriores que no se borraron.
  const summaries = { ...doc.years.summaries }
  const first = Number(minKey([...Object.keys(h.completions), ...Object.keys(h.slips || {}), ...dated(f), ...h.habits.filter(isOld(to)).map((v) => v.freq.date)]).slice(0, 4)) || year
  for (let y = first; y <= year; y++) if (!archivedIn(doc, y) || !summaries[y]) summaries[y] = buildSummary({ habits: h, finance: f, stats, goals }, y, today, now)

  const run = streaks(h.habits, h.completions, to, today, h.archive, failedDays(h.habits, h.slips || {}, at, to, h.archive), h.purged)
  const best = streaks(h.habits, h.completions, today, today, h.archive, failedDays(h.habits, h.slips || {}, at, today, h.archive), h.purged).settled
  // Las demás rachas del perfil, vistas al terminar el día de corte.
  const next = shiftDay(to, 1)
  const runs = habitRuns(h.habits, upTo(h.completions, to), next, h.archive, h.purged?.runs)
  const clean = cleanStreak(h.habits, h.archive || [], upTo(h.slips, to), at, next, h.purged?.clean)
  const control = controlStreak({ ...f, ...upToMoney(f, moneyTo) }, stats, shiftDay(moneyTo, 1))
  const markH = { to, at: now, digest: digestOf(habitHistory(h, to)), streak: run.current, best: run.settled, quits: quitCarry(h.habits, h.archive || [], h.slips || {}, to, h.purged?.quits), runs, clean: { streak: clean.current, best: clean.best }, ...(h.purged ? { prev: h.purged } : {}) }
  const saved = savedFor(goals, f, moneyTo)
  const returns = returnsUpTo(f, moneyTo)
  const payments = paymentsUpTo(f, moneyTo)
  const markF = { to: moneyTo, at: now, digest: digestOf(financeHistory(f, moneyTo)), run: { streak: control.current, best: control.best }, ...(saved.length ? { saved } : {}), ...(returns.length ? { returns } : {}), ...(payments.length ? { payments } : {}), ...(f.purged ? { prev: f.purged } : {}) }
  return { ...doc, habits: trimHabits(h, markH), finance: trimFinance(f, markF), stats: { ...stats, best: Math.max(stats.best, best) }, years: { ...doc.years, summaries } }
}

// Lo apartado en Ahorro que se va a borrar y cuenta para alguna meta de ahorro o tiene un piso en la pirámide (pyramid.js), sumado por día, etiqueta y vínculo.
function savedFor(goals, f, to) {
  const from = minKey(goals.items.filter((g) => g.type === 'saving').map((g) => g.createdAt))
  const by = new Map()
  for (const e of savingsOf({ ...f, purged: undefined })) {
    if (e.date > to || !((from && e.date >= from) || e.fund || e.goalId || e.subtype === 'investment')) continue
    const link = savingLink({ ...e, block: 'savings', debtId: undefined })
    const k = `${e.date}|${Object.values(link).join('|')}|${tagKey(e.tag)}`
    by.set(k, { date: e.date, tag: e.tag, amount: (by.get(k)?.amount || 0) + e.amount, ...link })
  }
  return [...by.values()]
}

// ¿Ya falta detalle de ese año? Entonces vale el resumen guardado, no uno calculado con lo que queda.
export const archivedIn = (doc, year) => [doc.habits.purged?.to, doc.finance.purged?.to].some((to) => to >= `${year}-01-01`)
export const yearView = (doc, year, today) => (archivedIn(doc, year) && doc.years.summaries[year]) || buildSummary(doc, year, today, 0)

// ---------- Deshacer ----------

const back = (mark) => (mark.prev ? { purged: mark.prev } : {})

// Devuelve a Hábitos el último tramo borrado, desde otro documento que aún lo tiene. Lo posterior al corte no cambia.
export function untrimHabits(h, source) {
  const { to } = h.purged
  const floor = shiftDay(to, 1)
  const old = isOld(to)
  const versions = [...(source.archive || []), ...source.habits]
  // El inicio que tenía la versión que cruza el corte.
  const reopen = (v) => {
    if (v.since !== floor) return v
    const was = versions.find((x) => x.id === v.id && startOf(x) <= to && (!x.to || x.to > to))
    return was ? { ...v, since: was.since } : v
  }
  const missing = (list, now) => list.filter(old).filter((v) => !now.some((x) => stable(x) === stable(v)))
  const habits = h.habits.map(reopen)
  const ids = new Set(habits.map((x) => x.id))
  return validateData({
    habits: [...habits, ...missing(source.habits, habits).filter((v) => !ids.has(v.id))], archive: [...missing(source.archive || [], []), ...(h.archive || []).map(reopen)],
    completions: { ...upTo(source.completions, to), ...h.completions }, slips: { ...upTo(source.slips, to), ...(h.slips || {}) }, ...back(h.purged),
  })
}
export function untrimFinance(f, source) {
  const { to } = f.purged
  const { purged, ...rest } = f
  const old = (k) => source[k].filter((x) => x.date <= to)
  return validateFinance({ ...rest, expenses: [...old('expenses'), ...f.expenses], extras: [...old('extras'), ...f.extras], incomes: [...old('incomes'), ...f.incomes], ...back(purged) })
}

// Recupera el último año borrado desde su archivo. Solo si es exactamente el que se borró.
export function restoreYear(doc, text) {
  let raw
  let data
  let finance
  try { raw = JSON.parse(text); data = validateData(raw); finance = validateFinance(raw.finance) } catch { throw new Error(tr('Ese archivo no se puede leer.')) }
  const [h, f] = [doc.habits.purged, doc.finance.purged]
  if (!h || !f) throw new Error(tr('No hay ningún año borrado que recuperar.'))
  if (digestOf(habitHistory(data, h.to)) !== h.digest || digestOf(financeHistory(finance, f.to)) !== f.digest) throw new Error(tr('Ese archivo no es el del último año borrado, o fue modificado. No se cambió nada.'))
  return { ...doc, habits: untrimHabits(doc.habits, data), finance: untrimFinance(doc.finance, finance) }
}

// ---------- Sincronización ----------

const SECTIONS = { habits: [habitHistory, trimHabits, untrimHabits], finance: [financeHistory, trimFinance, untrimFinance] }
export const purgedOf = (doc) => ({ habits: doc.habits.purged?.to || '', finance: doc.finance.purged?.to || '' })

// Lo local antes de compararlo con la nube cuando solo uno de los dos borró un año. base: purgedOf de la última versión común
// (si ya tenía la marca y ahora falta, fue a propósito: se restauró). -> el mismo doc si no hay nada que ajustar.
export function reconcilePurge(doc, cloud, base = {}) {
  let out = doc
  for (const [s, [history, trim, untrim]] of Object.entries(SECTIONS)) {
    const [mine, theirs, was] = [doc[s].purged, cloud[s].purged, base[s] || '']
    if (theirs && theirs.to > was && theirs.to > (mine?.to || '')) {
      if (digestOf(history(doc[s], theirs.to)) === theirs.digest) out = { ...out, [s]: trim(doc[s], theirs) }
    } else if (mine && mine.to > was && mine.to > (theirs?.to || '') && digestOf(history(cloud[s], mine.to)) !== mine.digest) out = { ...out, [s]: untrim(doc[s], cloud[s]) }
  }
  return out
}

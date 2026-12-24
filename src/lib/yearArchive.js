// Archivado automático del año (lógica pura). NO MUEVE NI BORRA NADA: desde el 6 de enero, el detalle operativo del año
// anterior deja de mostrarse en las vistas y queda de solo lectura. Que esté archivado se DEDUCE de la fecha de hoy; no
// hay proceso que ejecutar ni copia que guardar. Por eso:
//   - no puede fallar a medias ni quedarse sin espacio (localStorage, la fila de la nube y los respaldos no crecen);
//   - es idempotente y dos dispositivos coinciden sin ponerse de acuerdo; una app antigua simplemente lo sigue mostrando;
//   - abrir la app semanas o años después da lo mismo, y un reloj adelantado se corrige solo al volver a su hora;
//   - notas, saldos, rachas y metas se calculan con todo, así que no cambian.
// Reabrir un año (years.open, sincronizado) lo devuelve entero a las vistas. Ocultar no libera espacio: para eso está
// borrarlo a mano, con archivo y confirmación (purge.js).
//
// CORTE. Es el 31 de diciembre, salvo con día de cierre propio: entonces el ciclo de enero empieza en diciembre y sus días
// siguen a la vista (Hábitos, desde que empieza ese ciclo; Finanzas, el mes completo). Se archivan con el año siguiente.
//
// Se conserva a la vista: hábitos, carpetas, reglas fijas, suscripciones, preferencias, cierres, resúmenes, metas, notas y diario.
import { own } from './financeStats.js'
import { periodAt, shiftDay } from './periods.js'
import { archiveFrom } from './years.js'

// Último día de cada sección que pertenece a un año: { habits, finance }.
export function cutsOf(stats, year) {
  const jan = `${year + 1}-01-01`
  return { habits: shiftDay(periodAt(jan, stats).start, -1), finance: shiftDay(`${periodAt(jan, own(stats)).start.slice(0, 7)}-01`, -1) }
}

// -> { year: último año archivado, hidden(section, 'YYYY-MM-DD') -> año archivado de ese día (0: se muestra),
// hiddenTo(section) -> último día oculto, isOpen(year): reabierto, archived(year) }. section: 'habits' | 'finance'.
export function createArchive({ stats, years, today }) {
  const y = Number(today.slice(0, 4))
  const year = today >= archiveFrom(y - 1) ? y - 1 : y - 2
  const memo = new Map()
  const cuts = (n) => { if (!memo.has(n)) memo.set(n, cutsOf(stats, n)); return memo.get(n) }
  const isOpen = (n) => years.open?.[n]?.on === true
  const hidden = (section, date) => {
    if (date > cuts(year)[section]) return 0
    const n = Number(date.slice(0, 4))
    const owner = date > cuts(n)[section] ? n + 1 : n
    return isOpen(owner) ? 0 : owner
  }
  // Último día que no se muestra en una sección.
  const hiddenTo = (section) => { let n = year; while (isOpen(n)) n--; return cuts(n)[section] }
  return { year, hidden, hiddenTo, isOpen, archived: (n) => n <= year && !isOpen(n) }
}

// Finanzas sin lo archivado, SOLO para listas y búsquedas. Los cálculos (saldos, notas, metas) usan siempre las completas.
export function visibleFinance(finance, archive) {
  const keep = (l) => { const out = l.filter((x) => !archive.hidden('finance', x.date)); return out.length === l.length ? l : out }
  const [expenses, extras, incomes] = [keep(finance.expenses), keep(finance.extras), keep(finance.incomes)]
  return expenses === finance.expenses && extras === finance.extras && incomes === finance.incomes ? finance : { ...finance, expenses, extras, incomes }
}

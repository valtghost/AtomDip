// Resumen del año en un HTML suelto, para guardar o imprimir (también como PDF). Lógica pura.
// SEGURIDAD: el archivo se abre fuera de la app y lleva textos del usuario (nombres de hábitos, metas, etiquetas). Todo
// lo que no es una etiqueta escrita aquí pasa por esc(), no hay scripts, enlaces ni recursos externos, y la política CSP
// del propio archivo los bloquearía. No lleva notas, diario, conversación de Dipas ni claves.
import { formatMoney } from './finance.js'
import { monthName } from './periods.js'
import { yearVerdict } from './years.js'
import { langOf, tr, trn, pct } from './i18n.js'

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }
export const esc = (s) => String(s ?? '').replace(/[&<>"'`]/g, (c) => ENTITIES[c])
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

const STATE = { get met() { return tr('Cumplida a tiempo (+100)') }, get late() { return tr('Cumplida tarde') }, get overdue() { return tr('Vencida sin cumplir') }, get dropped() { return tr('Abandonada') } }
const STYLE = 'body{font:16px/1.5 system-ui,sans-serif;color:#1a1f2b;max-width:44rem;margin:2rem auto;padding:0 1rem}h1{font-size:1.6rem;margin:0}h2{font-size:1.1rem;margin:2rem 0 .5rem}table{width:100%;border-collapse:collapse}td{padding:.3rem 0;border-bottom:1px solid #dde2ea;overflow-wrap:anywhere}td:last-child{text-align:right;white-space:nowrap;padding-left:1rem}.score{font-size:3rem;font-weight:600;line-height:1.1;margin:.5rem 0}.muted{color:#5b6473;font-size:.85rem}@media print{body{margin:0}h2,tr{break-inside:avoid;break-after:auto}}'

// Tabla de dos columnas; nada si no hay filas.
const table = (title, rows) => (rows.length ? `<h2>${esc(title)}</h2><table>${rows.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>` : '')
const days = (n) => trn(n, '{n} día', '{n} días')

// s: resumen (buildSummary o el guardado). -> texto HTML completo
export function yearReport(s) {
  const { habits: h, finance: f, goals: g, year } = s
  const v = yearVerdict(s)
  const money = (c) => formatMoney(c, f.currency)
  const grade = (m) => [cap(monthName(m.month)), m.live ? tr('{pct} % (sin cerrar)', { pct: m.pct }) : pct(m.pct)]
  return `<!DOCTYPE html>
<html lang="${langOf()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><meta name="referrer" content="no-referrer"><title>${esc(tr('AtomDip · Resumen de {year}', { year }))}</title><style>${STYLE}</style></head><body>
<h1>${esc(tr('Resumen de {year}', { year }))}</h1>
${v.score == null ? '' : `<p class="score">${esc(v.score)} %</p><p class="muted">${esc(tr('Qué tan cerca estuviste de la persona que quieres ser'))}</p>`}
<h2>${esc(v.title)}</h2><p>${esc(v.text)}</p>
${v.tips.length ? `<h2>${esc(tr('Para {year}', { year: year + 1 }))}</h2><ul>${v.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
${table(tr('Hábitos'), [[tr('Promedio anual'), h.avg == null ? tr('Sin nota') : pct(h.avg)], [tr('Racha máxima del año'), days(h.best)], [tr('Cumplidos'), tr('{done} de {total}', { done: h.done, total: h.total })]])}
${table(tr('Nota de cada mes'), h.months.map(grade))}
${table(tr('Por hábito'), h.items.map((i) => [i.name, tr('{done} de {total}', { done: i.done, total: i.total })]))}
${table(tr('Dejar y moderar (veces anotadas)'), h.quits.map((q) => [q.name, q.used]))}
${table(tr('Metas'), g.rows.length ? [[tr('Cumplidas a tiempo'), g.met], [tr('Falladas'), g.failed], [tr('Puntos'), g.points], ...g.rows.map((r) => [r.title, STATE[r.state]])] : [])}
${table(tr('Finanzas'), f.income || f.spent ? [[tr('Promedio anual'), f.avg == null ? tr('Sin nota') : pct(f.avg)], [tr('Ingresos'), money(f.income)], [tr('Gastos'), money(f.spent)], [tr('Balance'), money(f.net)], ...Object.entries({ needs: tr('Necesidades'), wants: tr('Gustos'), savings: tr('Ahorro / Inversión') }).map(([id, label]) => [label, money(f.blocks[id])]), ...(f.debt ? [[tr('Abonado a deudas (ya incluido)'), money(f.debt.paid)]] : [])] : [])}
${table(tr('Saldo por moneda'), f.currencies.length > 1 ? f.currencies.map((c) => [c.currency, formatMoney(c.net, c.currency)]) : [])}
<p class="muted">${esc(tr('Generado por AtomDip en este dispositivo.'))}</p>
</body></html>
`
}

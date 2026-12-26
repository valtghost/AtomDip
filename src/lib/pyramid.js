// Pirámide de Resiliencia Financiera (lógica pura): tres pisos que se llenan con lo que ya está en Finanzas. No guarda totales: se calcula.
// Contrato completo: docs/contratos.md, sección 19. Es una guía, no asesoría financiera, y nunca impide registrar nada.
//
//   1 base    fondo de emergencia. Objetivo = gasto mensual × meses. Gasto mensual = lo mayor entre los gastos fijos activos de Necesidades y
//             la parte de Necesidades (50 % o la que se eligiera) de los ingresos fijos activos. Las cuotas de deudas no entran.
//             Se llena con el saldo de partida declarado (pyramid.opening) y los aportes desde ese día con destino «Fondo de emergencia» (fund)
//             o a la meta elegida como meta del fondo (pyramid.goalId).
//   2 goals   aportes de Ahorro vinculados a las demás metas de ahorro. Objetivo = la suma de sus montos; lo que pasa del monto de una no tapa a otra.
//   3 growth  aportes marcados como Inversión, salvo los de inversiones terminadas (ese dinero ya volvió). Referencia = lo mismo que la Base.
//
// Cada movimiento cae en un solo sitio. Un Ahorro sin destino, o sin decir si fue ahorro o inversión, no se adivina: queda en `loose`.
// Una inversión sin gasto registrado no suma (`unrecorded`): su costo no dice si salió de aquí.
import { addDays, fromKey, toKey } from './dates.js'
import { activeDebts, monthlyRate } from './debts.js'
import { fixedPlan } from './finance.js'
import { savingsOf } from './goals.js'

export const DEFAULT_MONTHS = 3
export const MONTHS = [1, 3, 6, 12]
export const HIGH_RATE = 20 // % efectivo anual desde el que una deuda se considera de alto interés
export const BALANCED = 50 // % de cada piso para darlos por equilibrados
export const FLOORS = ['base', 'goals', 'growth']

export const monthsOf = (finance) => finance.pyramid?.months || DEFAULT_MONTHS
export const yearlyRate = (debt) => ((1 + monthlyRate(debt)) ** 12 - 1) * 100
const sum = (list) => list.reduce((a, x) => a + x.amount, 0)

// -> { have, target, missing, pct: 0-100 o null sin objetivo, done }
const floorOf = (have, target) => ({ have, target, missing: Math.max(0, target - have), pct: target > 0 ? Math.min(100, Math.floor((have / target) * 100)) : null, done: target > 0 && have >= target })

// Aportes que cuentan desde el corte de «Empezar de 0» (day). Si hay algo anterior (se importó un respaldo viejo), el propio día del corte
// tampoco cuenta: no se sabe de qué lado es.
function movesSince(finance, day, today) {
  const all = savingsOf(finance).filter((e) => e.date <= today)
  if (!day) return { moves: all, ok: () => true }
  const old = [...all, ...finance.expenses, ...finance.extras, ...finance.incomes].some((e) => e.date < day) || finance.pyramid?.opening?.date < day
  const ok = (date) => (old ? date > day : date >= day)
  return { moves: all.filter((e) => ok(e.date)), ok }
}

// goals: resueltas o no · debts: opcional · day: corte de «Empezar de 0» ('' = ninguno)
export function pyramid({ finance, investments, goals, debts, today, day = '' }) {
  const { month } = fixedPlan(finance)
  const needs = month.blocks.find((b) => b.id === 'needs')
  const [fixed, share] = [needs.fixed, needs.assigned]
  const monthly = Math.max(fixed, share)
  const months = monthsOf(finance)
  const target = monthly * months

  const { moves, ok } = movesSince(finance, day, today)
  const { goalId: fundGoal = '', opening: declared } = finance.pyramid || {}
  const opening = declared && declared.date <= today && ok(declared.date) ? declared : null
  const at = { base: [], goals: [], growth: [], back: [], loose: [] }
  const closed = new Set(investments.items.filter((i) => i.status === 'closed').map((i) => i.id))
  for (const e of moves) {
    if (e.subtype === 'investment') at[closed.has(e.investmentId) ? 'back' : 'growth'].push(e)
    else if (e.fund || (e.goalId && e.goalId === fundGoal)) { if (!opening || e.date >= opening.date) at.base.push(e) } // antes del saldo declarado: ya está dentro de él
    else at[e.goalId ? 'goals' : 'loose'].push(e)
  }

  const saving = goals.items.filter((g) => g.type === 'saving' && ok(g.createdAt))
  const purposes = saving.filter((g) => g.id !== fundGoal && g.state !== 'dropped').map((g) => ({ id: g.id, title: g.title, target: g.saving.amount, have: sum(at.goals.filter((e) => e.goalId === g.id)) }))
  const kept = purposes.reduce((a, g) => a + Math.min(g.have, g.target), 0)
  const spent = new Set(at.growth.map((e) => e.investmentId))

  const balance = Math.max(0, (opening?.amount || 0) + sum(at.base))
  const floors = {
    base: { ...floorOf(balance, target), monthly, fixed, share, months, opening },
    goals: { ...floorOf(kept, purposes.reduce((a, g) => a + g.target, 0)), items: purposes, extra: sum(at.goals) - kept }, // extra: de más, o de metas abandonadas o eliminadas
    growth: { ...floorOf(sum(at.growth), target), items: investments.items.filter((i) => spent.has(i.id)).map((i) => ({ id: i.id, title: i.name, have: sum(at.growth.filter((e) => e.investmentId === i.id)) })), back: sum(at.back), unrecorded: investments.items.filter((i) => i.status !== 'closed' && !spent.has(i.id)).map((i) => i.name) },
  }
  const heavy = debts ? activeDebts(debts, finance, today).filter((x) => yearlyRate(x.debt) >= HIGH_RATE)
    .map(({ debt, status }) => ({ id: debt.id, name: debt.name, rate: yearlyRate(debt), left: status.mismatch ? 0 : status.base?.remaining || 0 })).sort((a, b) => b.rate - a.rate) : []
  return {
    ...floors, heavy, fundGoal: saving.find((g) => g.id === fundGoal) || null, saving, loose: { total: sum(at.loose), items: at.loose.filter((e) => e.id).sort((a, b) => (a.date < b.date ? 1 : -1)) },
    balanced: FLOORS.every((f) => floors[f].pct >= BALANCED),
  }
}

// El saldo se guarda como el que había al empezar hoy: así los aportes de hoy, ya incluidos en lo que se declara, no cuentan dos veces.
// p: pyramid(...) · balance: lo que hay de verdad ahora
export function openingFor(p, balance, today, finance) {
  const { goalId } = finance.pyramid || {}
  const todays = sum(savingsOf(finance).filter((e) => e.date === today && e.subtype !== 'investment' && (e.fund || (e.goalId && e.goalId === goalId))))
  return { amount: balance - todays, date: today }
}

const endOfMonth = (today, n) => { const d = fromKey(today); return toKey(addDays(new Date(d.getFullYear(), d.getMonth() + n + 1, 1), -1)) }
// Monto y fecha que se proponen para la meta de un piso: lo que falta, al ritmo de la parte de Ahorro / Inversión de los ingresos fijos
// (un año si no hay), entre 1 y 60 meses. -> { amount, date, monthly } o null si no falta nada o no hay objetivo.
export function goalPlan(p, floor, finance, today) {
  const { missing } = p[floor]
  if (floor === 'goals' || !missing) return null
  const monthly = fixedPlan(finance).month.blocks.find((b) => b.id === 'savings').assigned
  return { amount: missing, date: endOfMonth(today, monthly > 0 ? Math.min(60, Math.max(1, Math.ceil(missing / monthly))) : 12), monthly }
}

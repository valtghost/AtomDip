// Señales para elegir la frase de «Hoy» (lógica pura). Salen de lo que la app ya calcula, no se guardan ni se envían, y respetan «Empezar de 0».
//   over / onplan            ciclo actual de Finanzas: Necesidades o Gustos por encima de su parte, o todo dentro
//   base / baseDone          Base de la pirámide en construcción o completa
//   streak / restart         racha general de 7 días o más, o cortada después de haber tenido una
//   proteinLeft / proteinMet proteína de hoy. Nunca con «solo registrar» ni con menos de 18 años (no hay meta), y nunca por calorías.
import { shiftDay } from './periods.js'
import { cycleStats } from './financeStats.js'
import { foodSince, moneySince } from './epoch.js'
import { dayOf } from './food.js'
import { pyramid } from './pyramid.js'

export const SIGNALS = ['over', 'onplan', 'base', 'baseDone', 'streak', 'restart', 'proteinLeft', 'proteinMet']
export const LONG_RUN = 7
const REAL_RUN = 3

// Una racha no puede ser más larga que los días que van desde el corte (un respaldo antiguo importado la alargaría).
const sinceCut = (n, day, today) => { if (!day) return n; let k = 0; while (k < n && shiftDay(today, -k) >= day) k++; return k }

// data: { metrics, period (ciclo de Finanzas), finance, investments, debts, goals (resueltas), food, day (corte, '' = ninguno) }
export function signalsOf({ metrics, period, finance, investments, debts, goals, food, day = '' }, today, slot) {
  const out = []
  const cycle = cycleStats(moneySince({ finance, investments, goals, stats: {}, today }, day).finance, period, today)
  if (cycle.income > 0 && cycle.pct != null) {
    if (cycle.blocks.some((b) => b.over > 0)) out.push('over')
    else if (cycle.clean) out.push('onplan')
  }
  const { base } = pyramid({ finance, investments, goals, debts, today, day })
  if (base.pct != null) out.push(base.done ? 'baseDone' : 'base')
  if (sinceCut(metrics.streak, day, today) >= LONG_RUN) out.push('streak')
  else if (!metrics.streak && sinceCut(metrics.best, day, today) >= REAL_RUN) out.push('restart')
  const eaten = dayOf(foodSince(food, day), today, today)
  if (eaten.target && eaten.items.length) {
    if (!eaten.left.protein) out.push('proteinMet')
    else if (slot !== 'morning') out.push('proteinLeft') // por la mañana aún no dice nada
  }
  return out
}

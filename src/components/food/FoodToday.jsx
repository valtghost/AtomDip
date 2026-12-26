import { dayOf } from '../../lib/food.js'
import { tr, trn } from '../../lib/i18n.js'
import { grams, kcal } from './FoodParts.jsx'

// En Hoy: una línea, solo si ya usa Alimentación.
export function FoodToday({ food, today, onOpen }) {
  const d = dayOf(food, today, today)
  if (!food.base && !d.items.length) return null
  return (
    <button type="button" onClick={onOpen} className="card flex min-h-11 w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm hover:border-accent/50">
      <span className="font-medium">{tr('Alimentación')}</span>
      <span className="min-w-0 text-right text-xs tabular-nums muted">
        {d.target ? (d.left.protein > 0 ? tr('{kcal} de {goal} · faltan {left} de proteína', { kcal: kcal(d.totals.kcal), goal: kcal(d.target.kcal), left: grams(d.left.protein) }) : tr('{kcal} de {goal} · proteína completa', { kcal: kcal(d.totals.kcal), goal: kcal(d.target.kcal) })) : trn(d.items.length, '{n} insumo · {kcal}', '{n} insumos · {kcal}', { kcal: kcal(d.totals.kcal) })}
      </span>
    </button>
  )
}

import Fill from '../Fill.jsx'
import { fmtDec, fmtNum, tr } from '../../lib/i18n.js'

export const grams = (n) => tr('{n} g', { n: fmtDec(n) })
export const kcal = (n) => tr('{n} kcal', { n: fmtNum(n) })

// Avance hacia una meta. Pasarse no cambia el color: no es un error.
export function Meter({ label, now, goal, unit }) {
  const pct = Math.round((now / goal) * 100)
  return (
    <div className="space-y-1">
      <p className="flex flex-wrap justify-between gap-x-3 text-sm"><span>{label}</span><span className="tabular-nums"><span className="font-medium">{unit(now)}</span> <span className="muted">{tr('de {goal}', { goal: unit(goal) })}</span></span></p>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, pct)} aria-valuetext={tr('{now} de {goal}', { now: unit(now), goal: unit(goal) })} className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700"><Fill pct={pct} className="bg-accent" /></div>
    </div>
  )
}

// De dónde viene la energía registrada: proteínas y carbohidratos a 4 kcal por gramo, grasas a 9.
export function MacroBar({ totals: t }) {
  const rows = [
    ['protein', tr('Proteínas'), t.protein, 4, 'bg-accent'],
    ['carbs', tr('Carbohidratos'), t.carbs, 4, 'bg-info'],
    ['fat', tr('Grasas'), t.fat, 9, 'bg-slate-500 dark:bg-slate-400'],
  ]
  const sum = rows.reduce((a, [, , g, k]) => a + g * k, 0)
  return (
    <div className="space-y-1.5">
      <div aria-hidden="true" className="flex h-2 gap-px overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700">
        {sum > 0 && rows.map(([id, , g, k, color]) => g > 0 && <span key={id} className={color} style={{ width: `${(g * k * 100) / sum}%` }} />)}
      </div>
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {rows.map(([id, label, g, , color]) => <div key={id} className="flex items-center gap-1.5"><span aria-hidden="true" className={`h-2 w-2 rounded-full ${color}`} /><dt className="muted">{label}</dt><dd className="font-medium tabular-nums">{grams(g)}</dd></div>)}
      </dl>
    </div>
  )
}

export const macrosText = (i) => tr('{kcal} · P {protein} · C {carbs} · G {fat}', { kcal: kcal(i.kcal), protein: grams(i.protein), carbs: grams(i.carbs), fat: grams(i.fat) })

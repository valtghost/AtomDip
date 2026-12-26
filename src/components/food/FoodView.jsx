import { useState } from 'react'
import { ChevronDown, Pencil, Plus } from 'lucide-react'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { linkBtn, plainBtn, primaryBtn } from '../cloud/status.js'
import { Segmented } from '../finance/Modal.jsx'
import { ACTIVITIES, dayOf, FOOD_NOTE, FOOD_PRIVACY, goalName, GOALS, isPlain, precisionText, scoreText } from '../../lib/food.js'
import { toKey } from '../../lib/dates.js'
import { fmtOnce } from '../../lib/habits.js'
import { fmtDec, tr, trn } from '../../lib/i18n.js'
import { useToday } from '../../lib/useToday.js'
import { BaseModal, GoalModal } from './BaseModal.jsx'
import { grams, kcal, MacroBar, macrosText, Meter } from './FoodParts.jsx'
import ItemModal from './ItemModal.jsx'

const SHOWN = 7

// Un «0/100» a media mañana no dice nada: la puntuación de hoy aparece cuando empieza a sumar.
// Hábitos › Alimentación. Hoy se registra y se corrige; lo pasado solo se lee, con la meta que tenía ese día.
export default function FoodView({ api, dipas }) {
  const { food } = api
  const today = toKey(useToday())
  const [open, setOpen] = useState(null) // null | 'base' | { goal } | { item }
  const [all, setAll] = useState(false)
  const close = () => setOpen(null)
  const { base } = food
  const day = dayOf(food, today, today)
  // Con el id del insumo: uno nuevo queda el último del día.
  const saveItem = (d) => { const r = api.saveItem(today, d); return r.ok ? { ok: true, id: d.id || r.value.days[today].items.at(-1).id } : r }
  const past = Object.keys(food.days).filter((k) => k < today).sort().reverse()
  const add = <button type="button" className={`${primaryBtn} inline-flex items-center gap-1.5`} onClick={() => setOpen({ item: null })}><Plus size={16} aria-hidden="true" />{tr('Añadir insumo')}</button>
  return (
    <div className="space-y-5">
      <section className="card space-y-4 px-4 py-4" aria-label={tr('Hoy')}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="section-title">{tr('Hoy')}</h2>
          {day.score?.n > 0 && <Score day={day} open />}
        </div>
        {day.target ? (
          <>
            <Meter label={tr('Energía')} now={day.totals.kcal} goal={day.target.kcal} unit={kcal} />
            <Meter label={tr('Proteínas')} now={day.totals.protein} goal={day.target.protein} unit={grams} />
            <p className="text-sm font-medium" role="status">{day.left.protein > 0 ? tr('Te faltan {left} de proteína hoy.', { left: grams(day.left.protein) }) : tr('Llegaste a tu meta de proteína de hoy.')}</p>
          </>
        ) : <p className="text-sm">{base ? tr('Llevas {kcal} registradas.', { kcal: kcal(day.totals.kcal) }) : tr('Con tu peso, tu actividad y un objetivo calculo una meta orientativa de calorías y proteínas. También puedes solo registrar.')}</p>}
        {day.items.length > 0 && <MacroBar totals={day.totals} />}
        {day.score && <p className="text-xs muted">{scoreText(day.score, day.target.goal, true)}</p>}
        <div className="flex flex-wrap gap-2">
          {!base && <button type="button" className={primaryBtn} onClick={() => setOpen('base')}>{tr('Configurar mi meta')}</button>}
          {add}
        </div>
      </section>

      {day.items.length > 0 && (
        <ul className="rows" aria-label={tr('Insumos de hoy')}>
          {day.items.map((i) => (
            <li key={i.id} className="flex items-center gap-1 px-4 py-2.5">
              <ItemText i={i} />
              <button type="button" className="icon-btn shrink-0" onClick={() => setOpen({ item: i })} aria-label={tr('Corregir {name}', { name: i.name })} title={tr('Corregir')}><Pencil size={16} /></button>
              <HoldToDeleteButton onConfirm={() => api.removeItem(today, i.id)} label={tr('Eliminar {name}', { name: i.name })} confirmText={tr('¿Eliminar «{name}» de hoy?', { name: i.name })} className="icon-btn shrink-0 hover:!text-danger" />
            </li>
          ))}
        </ul>
      )}

      {base && (
        <section className="card space-y-3 px-4 py-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="section-title">{isPlain(base) ? tr('Solo registro') : tr('Tu objetivo')}</h2>
            <button type="button" className={`${linkBtn} min-h-9 !text-sm`} onClick={() => setOpen('base')}>{tr('Editar datos')}</button>
          </div>
          {!isPlain(base) && <Segmented compact label={tr('Objetivo')} options={GOALS} value={base.goal} onChange={(goal) => goal !== base.goal && setOpen({ goal })} />}
          <p className="text-sm">{tr('{weight} kg', { weight: fmtDec(base.weight) })} · {ACTIVITIES.find(([k]) => k === base.activity)[1]}</p>
          {day.target && <p className="text-xs muted">{precisionText(base)}</p>}
        </section>
      )}

      {past.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="section-title">{tr('Días pasados')}</h2>
            <p className="text-xs muted">{tr('Solo lectura, con la meta que tenías cada día.')}</p>
          </div>
          <ul className="rows">{(all ? past : past.slice(0, SHOWN)).map((k) => <PastDay key={k} day={dayOf(food, k, today)} />)}</ul>
          {past.length > SHOWN && <button type="button" className={`${linkBtn} min-h-9`} onClick={() => setAll(!all)}>{all ? tr('Ver menos') : tr('Ver los {length}', { length: past.length })}</button>}
        </section>
      )}

      <div className="space-y-2 text-xs muted">
        <p>{tr(FOOD_NOTE)}</p>
        <p>{tr(FOOD_PRIVACY)}</p>
        <details>
          <summary className="min-h-6 cursor-pointer rounded font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">{tr('Cómo se calcula')}</summary>
          <p className="mt-1.5">{tr('Gasto en reposo: Mifflin–St Jeor si pones talla y edad; si no, la ecuación por peso de FAO/OMS/ONU. Se multiplica por tu actividad (de 1,4 a 2). Déficit: 15 % menos, hasta 500 kcal y nunca por debajo de 1200 o 1500. Superávit: 10 % más, hasta 300. Proteína: de 1 a 1,6 g por kilo.')}</p>
          <p className="mt-1.5">{tr('Puntuación: 60 puntos por quedar cerca de la meta de energía de tu objetivo y 40 por la proteína. Quedarse muy por debajo la baja, también en déficit: quedarse corto nunca suma.')}</p>
        </details>
      </div>

      {open === 'base' && <BaseModal base={base} onSave={api.setBase} onClose={close} />}
      {open?.goal && <GoalModal base={base} goal={open.goal} onSave={api.setBase} onClose={close} />}
      {open && 'item' in Object(open) && <ItemModal item={open.item} ids={Object.values(food.days).flatMap((d) => d.items.map((i) => i.id))} dipas={dipas} onSave={saveItem} onClose={close} />}
    </div>
  )
}

const Score = ({ day, open = false }) => <span className="shrink-0 text-sm tabular-nums"><span className="font-semibold">{day.score.n}</span><span className="muted">/100{open && ` · ${tr('por ahora')}`}</span></span>

const ItemText = ({ i }) => (
  <span className="min-w-0 flex-1">
    <span className="block break-words text-sm font-medium">{i.name}{i.est && <span className="font-normal muted"> · {tr('estimado')}</span>}</span>
    <span className="block text-xs tabular-nums muted">{macrosText(i)}</span>
  </span>
)

function PastDay({ day }) {
  return (
    <li>
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-4 py-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1"><span className="block">{fmtOnce(day.key)}</span><span className="block text-xs tabular-nums muted">{kcal(day.totals.kcal)} · {tr('{n} de proteína', { n: grams(day.totals.protein) })}</span></span>
          {day.score && <Score day={day} />}
          <ChevronDown size={16} aria-hidden="true" className="shrink-0 muted transition-transform duration-200 group-open:rotate-180" />
        </summary>
        <div className="space-y-3 px-4 pb-4">
          {day.target && <p className="text-xs muted">{tr('{goal}: meta de {kcal} y {protein} de proteína.', { goal: goalName(day.target.goal), kcal: kcal(day.target.kcal), protein: grams(day.target.protein) })} {scoreText(day.score, day.target.goal)}</p>}
          <MacroBar totals={day.totals} />
          <ul className="space-y-2">{day.items.map((i) => <li key={i.id} className="flex"><ItemText i={i} /></li>)}</ul>
        </div>
      </details>
    </li>
  )
}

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

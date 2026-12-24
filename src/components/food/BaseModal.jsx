import { useState } from 'react'
import TopModal from '../TopModal.jsx'
import Select from '../Select.jsx'
import { Field, fieldCls, ModalFooter, Segmented, Switch } from '../finance/Modal.jsx'
import { ACTIVITIES, baseError, FOOD_NOTE, goalHelp, GOALS, goalName, isMinor, LIMITS, numOf, precisionText, SEXES, targetOf } from '../../lib/food.js'
import { fmtDec, tr } from '../../lib/i18n.js'
import { grams, kcal } from './FoodParts.jsx'

const text = (n) => (n == null ? '' : fmtDec(n))

// Qué meta sale con esos datos. before: la de ahora, si cambia.
export function TargetPreview({ base, before }) {
  const t = targetOf(base)
  if (!t) return null
  const line = (label, now, old) => <div className="flex justify-between gap-3"><dt className="muted">{label}</dt><dd className="text-right tabular-nums">{old && old !== now ? `${old} → ` : ''}<span className="font-medium">{now}</span></dd></div>
  return (
    <div className="space-y-2 rounded-xl bg-slate-100 px-3 py-3 text-sm dark:bg-ink-800">
      <dl className="space-y-1">
        {line(tr('Mantenimiento estimado'), kcal(t.keep))}
        {line(tr('Meta diaria estimada'), kcal(t.kcal), before && kcal(before.kcal))}
        {line(tr('Proteínas al día'), grams(t.protein), before && grams(before.protein))}
      </dl>
      {t.floored && <p className="text-xs">{tr('Subí la meta al mínimo que propongo sin supervisión profesional.')}</p>}
      <p className="text-xs muted">{precisionText(base)}</p>
    </div>
  )
}

// Datos base y objetivo. Al guardar cambia la meta de hoy; las de días pasados quedan como estaban.
export function BaseModal({ base, onSave, onClose }) {
  const [f, setF] = useState(() => ({ weight: text(base?.weight), height: text(base?.height), age: text(base?.age), sex: base?.sex || '', activity: base?.activity || '', goal: base?.goal || 'keep', plain: !!base?.plain }))
  const [error, setError] = useState('')
  const set = (k) => (v) => { setError(''); setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v })) }
  const minor = isMinor(numOf(f.age))
  const free = f.plain || minor
  const draft = { weight: numOf(f.weight), height: numOf(f.height), age: numOf(f.age), sex: f.sex, activity: f.activity, goal: free && f.goal === 'cut' ? 'keep' : f.goal, plain: f.plain }
  const bad = baseError(draft)
  const submit = (e) => {
    e.preventDefault()
    if (bad) return setError(bad)
    const r = onSave(draft)
    if (r.ok) onClose()
    else setError(r.error)
  }
  const number = (k, label, hint, extra) => <Field label={label} hint={hint}><input className={`${fieldCls} tabular-nums`} inputMode="decimal" autoComplete="off" maxLength={6} value={f[k]} onChange={set(k)} {...extra} /></Field>
  return (
    <TopModal title={base ? tr('Tus datos de Alimentación') : tr('Configurar Alimentación')} onClose={onClose} onSubmit={submit} footer={<ModalFooter onClose={onClose} />}>
      <p className="rounded-xl border border-warn/40 bg-warn/10 p-3 text-xs">{tr(FOOD_NOTE)}</p>
      {number('weight', tr('Peso (kg)'), '', { autoFocus: !base })}
      <Field label={tr('Actividad')}><Select value={f.activity} onChange={set('activity')} options={[...(f.activity ? [] : [['', tr('Elige una opción')]]), ...ACTIVITIES]} /></Field>
      <fieldset className="space-y-3">
        <legend className="text-xs muted">{tr('Opcional: afina la estimación')}</legend>
        <div className="grid grid-cols-2 gap-3">
          {number('height', tr('Talla (cm)'))}
          {number('age', tr('Edad'))}
        </div>
        <Field label={tr('Sexo (para la fórmula)')}><Select value={f.sex} onChange={set('sex')} options={SEXES} /></Field>
      </fieldset>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm">{tr('Solo registrar, sin metas ni puntuación')}</span>
        {minor ? <span className="text-xs muted">{tr('Activado')}</span> : <Switch checked={f.plain} onChange={set('plain')} label={tr('Solo registrar, sin metas ni puntuación')} />}
      </div>
      {minor && <p className="text-xs muted">{tr('Con menos de {n} años solo se registra: estas fórmulas son para adultos y no propongo metas ni déficit.', { n: 18 })}</p>}
      {!free && (
        <div className="space-y-2">
          <span className="text-xs muted">{tr('Objetivo')}</span>
          <Segmented compact label={tr('Objetivo')} options={GOALS} value={f.goal} onChange={set('goal')} />
          <p className="text-xs muted">{goalHelp(f.goal)}</p>
          {!bad && <TargetPreview base={draft} before={targetOf(base)} />}
        </div>
      )}
      {base && <p className="text-xs muted">{tr('Cambia la meta de hoy en adelante. Los días pasados no cambian.')}</p>}
      {(error || (bad && draft.weight != null && (Number.isNaN(draft.weight) || draft.weight > LIMITS.weight[1]))) && <p role="alert" className="text-sm text-danger">{error || bad}</p>}
    </TopModal>
  )
}

// Cambiar solo el objetivo, con lo que cambia a la vista.
export function GoalModal({ base, goal, onSave, onClose }) {
  const [error, setError] = useState('')
  const next = { ...base, goal }
  const bad = baseError(next)
  const submit = (e) => { e.preventDefault(); const r = onSave({ goal }); if (r.ok) onClose(); else setError(r.error) }
  return (
    <TopModal title={tr('Cambiar a {goal}', { goal: goalName(goal) })} onClose={onClose} onSubmit={bad ? undefined : submit} footer={bad ? null : <ModalFooter onClose={onClose} submitLabel={tr('Cambiar objetivo')} />}>
      {bad ? <p className="text-sm">{bad}</p> : (
        <>
          <p className="text-sm">{goalHelp(goal)}</p>
          <TargetPreview base={next} before={targetOf(base)} />
          <p className="text-xs muted">{tr('Cambia la meta de hoy en adelante. Los días pasados no cambian.')}</p>
        </>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </TopModal>
  )
}

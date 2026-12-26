import { Field, Segmented } from './Modal.jsx'
import Select from '../Select.jsx'
import { linkBtn, plainBtn } from '../cloud/status.js'
import { SUBTYPES } from '../../lib/marks.js'
import { fmtShort, fromKey } from '../../lib/dates.js'
import { purchaseId } from '../../lib/investments.js'
import { tr } from '../../lib/i18n.js'

// Las que se pueden elegir: las abiertas y la que ya estaba vinculada (aunque se haya cumplido, terminado o eliminado).
const choices = (list, open, linkedId, gone) => {
  const shown = list.filter((x) => open(x) || x.id === linkedId)
  return [...shown.map((x) => [x.id, x.title || x.name]), ...(linkedId && !shown.some((x) => x.id === linkedId) ? [[linkedId, gone]] : [])]
}

// Dentro del bloque Ahorro / Inversión: qué fue (Ahorro o Inversión) y, si se quiere, a qué meta o inversión se vincula. El bloque
// no cambia: en el presupuesto y en Estadísticas los dos suman juntos.
//   value: { subtype, goalId, fund, investmentId } (fund: es del fondo de emergencia, sin meta) · onChange(cambio) · linked: el movimiento que se edita · goals: ya resueltas
//   onAdd('goal' | 'investment'): abre el alta sin perder lo escrito · box: ref del grupo, para devolverle el foco
const FUND = 'fund' // no choca con un id de meta: todos empiezan por «meta.»
export default function SavingLink({ value, onChange, linked, date, goals, investments, expenses, error, onAdd, box }) {
  const { subtype, goalId, fund, investmentId } = value
  const saving = goals.filter((g) => g.type === 'saving')
  const goalOptions = choices(saving, (g) => g.state === 'open', linked?.goalId || goalId, tr('Meta eliminada'))
  const investOptions = choices(investments, (i) => i.status === 'active', linked?.investmentId || investmentId, tr('Inversión eliminada'))
  const goal = saving.find((g) => g.id === goalId)
  const early = goal && date && date < goal.createdAt
  const twin = investmentId && linked?.id !== purchaseId(investmentId) && expenses.some((x) => x.id === purchaseId(investmentId))
  return (
    <div ref={box} tabIndex={-1} role="group" aria-label={tr('Ahorro o inversión')} className="fade-up space-y-3 rounded-xl border border-slate-200 p-3 outline-none dark:border-ink-700">
      <div className="space-y-1.5">
        <Segmented label={tr('Qué es')} options={SUBTYPES} value={subtype} onChange={(v) => onChange({ subtype: v })} />
        {error && <p className="text-xs text-danger" role="alert">{error}</p>}
      </div>
      {subtype === 'savings' && (
        <div key="savings" className="fade-up">
            <div className="space-y-1.5">
              <Field label={tr('Destino (opcional)')} hint={fund ? tr('Llena la Base de tu pirámide. No suma a tus otras metas.') : early ? tr('Esa meta empezó el {createdAt}: un gasto anterior no le suma.', { createdAt: fmtShort(fromKey(goal.createdAt)) }) : goalId ? tr('Suma solo a esta meta.') : tr('Sin elegir, suma a las metas que coincidan, como siempre.')}>
                <Select value={fund ? FUND : goalId} onChange={(v) => onChange(v === FUND ? { fund: true, goalId: '' } : { fund: false, goalId: v })} options={[['', tr('Sin destino concreto')], [FUND, tr('Fondo de emergencia')], ...goalOptions]} />
              </Field>
              <button type="button" className={`${linkBtn} min-h-9`} onClick={() => onAdd('goal')}>{goalOptions.length ? tr('Añadir otra meta') : tr('Añadir meta')}</button>
            </div>
        </div>
      )}
      {subtype === 'investment' && (
        <div key="investment" className="fade-up">
          {investOptions.length ? (
            <div className="space-y-1.5">
              <Field label={tr('Inversión (opcional)')} hint={tr('Solo las relaciona: su costo, cantidad y ganancia no cambian.')}>
                <Select value={investmentId} onChange={(v) => onChange({ investmentId: v })} options={[['', tr('Sin inversión concreta')], ...investOptions]} />
              </Field>
              {twin && <p className="text-xs text-warn" role="status">{tr('La compra de esa inversión ya está registrada como gasto. Guarda este solo si es otro aporte.')}</p>}
              <button type="button" className={`${linkBtn} min-h-9`} onClick={() => onAdd('investment')}>{tr('Añadir otra inversión')}</button>
            </div>
          ) : <Empty text={tr('Aún no tienes inversiones activas. Puedes guardar sin una.')} action={tr('Añadir inversión')} onClick={() => onAdd('investment')} />}
        </div>
      )}
    </div>
  )
}

function Empty({ text, action, onClick }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="min-w-0 flex-1 basis-40 text-xs muted">{text}</p>
      <button type="button" className={plainBtn} onClick={onClick}>{action}</button>
    </div>
  )
}

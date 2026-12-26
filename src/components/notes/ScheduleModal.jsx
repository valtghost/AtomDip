import { useState } from 'react'
import Modal, { Field, ModalFooter, fieldCls } from '../finance/Modal.jsx'
import DatePicker from '../DatePicker.jsx'
import TimeField, { halfTime } from '../TimeField.jsx'
import { toKey } from '../../lib/dates.js'
import { blockName, MAX_BLOCK } from '../../lib/schedule.js'
import { useToday } from '../../lib/useToday.js'
import { tr } from '../../lib/i18n.js'

// «Programar a las…»: lo mismo que arrastrar, con teclado o sin precisión. req: { text, date? }
export default function ScheduleModal({ req, onSchedule, onClose }) {
  const today = toKey(useToday())
  const [name, setName] = useState(() => blockName(req.text))
  const [date, setDate] = useState(req.date || today)
  const [time, setTime] = useState('')
  const [error, setError] = useState('')
  const submit = (e) => {
    e.preventDefault()
    const half = halfTime(e.currentTarget)
    const r = half ? { ok: false, error: half } : onSchedule(name, { date, time }, { quiet: true })
    if (!r.ok) return setError(r.error)
    onClose()
  }
  const edit = (fn) => (v) => { fn(v); setError('') }
  return (
    <Modal title={tr('Programar a las…')} onClose={onClose} onSubmit={submit} footer={<ModalFooter onClose={onClose} submitLabel={tr('Programar')} />}>
      <Field label={tr('Nombre en el Calendario')} hint={tr('Tu nota se queda como está. Solo este nombre pasa al Calendario, que Dipas sí puede consultar.')}>
        <input autoFocus className={fieldCls} value={name} maxLength={MAX_BLOCK} onChange={(e) => edit(setName)(e.target.value)} />
      </Field>
      <Field label={tr('Día')}><DatePicker value={date} min={today} onChange={edit(setDate)} quick={['today', 'tomorrow']} /></Field>
      <div className="flex min-h-9 items-center justify-between gap-3">
        <span className="text-sm">{tr('Hora')}</span>
        <TimeField value={time} onChange={edit(setTime)} />
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </Modal>
  )
}

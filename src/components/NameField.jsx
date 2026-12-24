import { useState } from 'react'
import { Pencil } from 'lucide-react'
import { MAX_ALIAS } from '../lib/profile.js'
import { Field, fieldCls } from './finance/Modal.jsx'
import { linkBtn, plainBtn, primaryBtn } from './cloud/status.js'
import { m, tr } from '../lib/i18n.js'

export const NAME_LABEL = m('¿Cómo quieres que te llame Dipas? (opcional)')
const NOTE = m('Es privado: otras personas nunca lo ven. Dipas lo usa solo de vez en cuando. Con Gemini, Groq o Claude, se les envía en esos mensajes; nunca en búsquedas web.')

export const NameInput = ({ value, onChange, ...props }) => <input className={fieldCls} value={value} maxLength={MAX_ALIAS} autoComplete="nickname" spellCheck={false} placeholder={tr('Tu nombre o apodo')} onChange={(e) => onChange(e.target.value)} {...props} />

// Ver y cambiar el nombre (Perfil y Ajustes). Vacío lo quita.
export default function NameField({ name, onSave, title }) {
  const [draft, setDraft] = useState(null) // null: sin editar
  const [error, setError] = useState('')
  const close = () => { setDraft(null); setError('') }
  const submit = (e) => { e.preventDefault(); const r = onSave(draft); if (r.ok) close(); else setError(r.error) }
  if (draft === null) {
    return (
      <div className="flex min-h-9 flex-wrap items-center gap-x-2">
        {name && <span className={`min-w-0 break-words ${title ? 'text-xl font-semibold' : 'text-sm'}`}>{name}</span>}
        <button type="button" className={name ? 'icon-btn shrink-0' : `${linkBtn} min-h-9`} aria-label={name ? tr('Cambiar tu nombre') : undefined} title={name ? tr('Cambiar tu nombre') : undefined} onClick={() => setDraft(name)}>{name ? <Pencil size={15} /> : tr('Decirle a Dipas cómo llamarte')}</button>
      </div>
    )
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-2 text-left">
      <Field label={tr(NAME_LABEL)} error={error} hint={tr(NOTE)}><NameInput autoFocus value={draft} aria-invalid={!!error} onChange={(v) => { setDraft(v); setError('') }} /></Field>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primaryBtn}>{name && !draft.trim() ? tr('Quitar nombre') : tr('Guardar nombre')}</button>
        <button type="button" className={plainBtn} onClick={close}>{tr('Cancelar')}</button>
      </div>
    </form>
  )
}

import { useState } from 'react'
import { checkPassword } from '../../lib/cloud/auth.js'
import Modal from '../finance/Modal.jsx'
import PasswordField from './PasswordField.jsx'
import PasswordRules from './PasswordRules.jsx'
import { plainBtn, primaryBtn } from './status.js'
import { tr } from '../../lib/i18n.js'

// Contraseña nueva, al llegar desde el enlace de recuperación. Hasta terminar no se sincroniza nada.
export default function RecoveryModal({ cloud }) {
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    const bad = checkPassword(password, repeat)
    setError(bad)
    if (bad || busy) return
    setBusy(true)
    const r = await cloud.setPassword(password)
    setBusy(false)
    if (!r.ok) setError(r.error)
  }
  const cancel = () => { if (!busy) cloud.signOut() }
  return (
    <div data-cloud>
      <Modal title={tr('Elige una contraseña nueva')} onClose={cancel} onSubmit={submit}>
        {cloud.user?.email && <p className="text-sm muted">{tr('Cuenta: {email}', { email: cloud.user.email })}</p>}
        <input type="email" autoComplete="username" value={cloud.user?.email || ''} readOnly hidden />
        <PasswordField label={tr('Contraseña nueva')} aria-describedby="password-rules" value={password} onChange={setPassword} autoComplete="new-password" autoFocus />
        <PasswordRules id="password-rules" password={password} />
        <PasswordField label={tr('Repítela')} value={repeat} onChange={setRepeat} autoComplete="new-password" />
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <p className="text-xs muted">{tr('Se cerrará la sesión en tus otros dispositivos.')}</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={cancel} disabled={busy} className={plainBtn}>{tr('Cancelar y salir')}</button>
          <button type="submit" disabled={busy} className={primaryBtn}>{busy ? tr('Guardando…') : tr('Guardar contraseña')}</button>
        </div>
      </Modal>
    </div>
  )
}

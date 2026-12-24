import { useEffect, useState } from 'react'
import { Eye } from 'lucide-react'
import PublicProfile from './PublicProfile.jsx'
import Modal, { Field, fieldCls } from '../finance/Modal.jsx'
import { dangerBtn, linkBtn, plainBtn, primaryBtn } from '../cloud/status.js'
import { useDebounced } from '../../lib/useDebounced.js'
import { MAX_USERNAME, normalizeUsername, usernameError } from '../../lib/social/username.js'
import { tr } from '../../lib/i18n.js'
import { trx } from '../trx.js'

// Mi @username: crearlo es lo que hace visible el perfil; quitarlo lo vuelve a ocultar.
export default function Username({ social }) {
  const { me } = social
  const [view, setView] = useState('') // '' | 'edit' | 'preview' | 'hide'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const close = () => { setView(''); setError('') }
  const hide = async () => { setBusy(true); const r = await social.hide(); setBusy(false); if (r.ok) close(); else setError(tr('No se quitó: {error}', { error: r.error })) }

  const { claim } = social
  if (!me) return <div className="card px-4 py-4">{claim?.busy ? <p role="status" className="text-sm muted">{tr('Creando tu @username…')}</p> : <Form key={claim?.name || ''} social={social} start={claim?.name} failed={claim?.error} />}</div>
  return (
    <div className="card space-y-3 px-4 py-4">
      {view === 'edit' ? <Form social={social} current={me.username} onDone={close} /> : (
        <>
          <p className="text-sm">{trx('Tu perfil es público como {username}. Quien tenga sesión y escriba ese nombre exacto puede abrirlo.', { username: <strong className="break-all font-semibold">@{me.username}</strong> })}</p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={`${plainBtn} inline-flex items-center gap-1.5`} onClick={() => setView('preview')}><Eye size={16} aria-hidden="true" />{tr('Ver cómo te ven')}</button>
            <button type="button" className={plainBtn} onClick={() => setView('edit')}>{tr('Cambiar @username')}</button>
            <button type="button" className="ml-auto min-h-9 text-xs text-danger hover:underline" onClick={() => setView('hide')}>{tr('Dejar de ser visible')}</button>
          </div>
        </>
      )}
      {view === 'preview' && <Modal title={tr('Así te ven')} onClose={close}><PublicProfile card={social.card} download={social.download} /></Modal>}
      {view === 'hide' && (
        <Modal title={tr('¿Dejar de ser visible?')} onClose={close}
          footer={<div className="flex justify-end gap-2"><button type="button" className={plainBtn} onClick={close}>{tr('Cancelar')}</button><button type="button" disabled={busy} className={dangerBtn} onClick={hide}>{busy ? tr('Quitando…') : tr('Borrar perfil público')}</button></div>}>
          <p className="text-sm">{tr('Se borran de la nube tu ficha pública, tu avatar y tu banner, y desapareces de las listas de quienes te agregaron. Tu progreso, tu foto y tus socios no cambian. Quien ya guardó una imagen tuya puede conservarla.')}</p>
          <p className="text-sm muted">{tr('@{username} queda reservado para ti 90 días; después, cualquiera podrá usarlo.', { username: me.username })}</p>
          {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        </Modal>
      )}
    </div>
  )
}

// start y failed: el que se pidió al crear la cuenta y por qué no se pudo usar.
function Form({ social, current = '', start = '', failed = '', onDone }) {
  const [text, setText] = useState(current || start)
  const [error, setError] = useState(failed)
  const [busy, setBusy] = useState(false)
  const [free, setFree] = useState(null) // { name, ok }
  const name = normalizeUsername(text)
  const settled = useDebounced(name, 500)
  const { available } = social
  useEffect(() => {
    if (!settled || settled === current || usernameError(settled)) return
    let on = true
    available(settled).then((r) => { if (on && r.ok) setFree({ name: settled, ok: r.data }) })
    return () => { on = false }
  }, [settled, current, available])
  const submit = async (e) => {
    e.preventDefault()
    const bad = usernameError(name)
    if (bad) return setError(bad)
    if (name === current) return onDone()
    setBusy(true)
    const r = await (current ? social.rename(name) : social.create(name))
    setBusy(false)
    if (!r.ok) setError(r.error || tr('No se pudo completar. Prueba de nuevo.'))
    else onDone?.()
  }
  const known = free?.name === name ? free.ok : null
  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      {current ? <p className="text-sm muted">{tr('Al cambiarlo, quienes te agregaron seguirán viéndote con el nombre nuevo. El anterior queda reservado para ti 90 días y no lleva a tu perfil.')}</p> : (
        <div className="space-y-1.5 text-sm">
          <p>{trx('Ahora nadie puede encontrarte. Al crear tu @username, cualquier persona con sesión en AtomDip que lo escriba verá <1>solo</1>: tu @username, avatar, banner, nivel, racha global e insignias desbloqueadas (con su nombre: alguna, como «Inversor frío» o «Inquebrantable», dice algo de ti).', { 1: (c) => <strong className="font-semibold">{c}</strong> })}</p>
          <p className="muted">{tr('Nunca verán tu correo, el nombre que usa Dipas, tus hábitos, notas, peso, comidas, inversiones, deudas ni presupuestos. Puedes dejar de ser visible cuando quieras.')}</p>
        </div>
      )}
      <Field label={tr('@username')} error={error || (known === false ? tr('Ese nombre no está disponible.') : '')} hint={known ? tr('Disponible.') : tr('De 3 a {maxUsername}: letras minúsculas sin tilde, números y _. Mejor si no es tu nombre completo.', { maxUsername: MAX_USERNAME })}>
        <input className={fieldCls} value={text} maxLength={40} autoCapitalize="off" autoComplete="off" spellCheck={false} placeholder={tr('@usuario')} aria-invalid={!!error || known === false} onChange={(e) => { setText(e.target.value); setError('') }} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className={primaryBtn}>{busy ? tr('Un momento…') : current ? tr('Guardar @username') : tr('Crear perfil público')}</button>
        {current && <button type="button" className={linkBtn} onClick={onDone}>{tr('Cancelar')}</button>}
      </div>
    </form>
  )
}

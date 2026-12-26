import { useState } from 'react'
import { checkCredentials } from '../../lib/cloud/auth.js'
import { fieldCls, Segmented } from '../finance/Modal.jsx'
import { CURRENCIES } from '../../lib/finance.js'
import Select from '../Select.jsx'
import { RegionPicker } from '../sleep/lazy.jsx'
import { NAME_LABEL, NameInput } from '../NameField.jsx'
import { MAX_USERNAME } from '../../lib/social/username.js'
import PasswordField from './PasswordField.jsx'
import PasswordRules from './PasswordRules.jsx'
import { linkBtn, primaryBtn } from './status.js'
import { tr } from '../../lib/i18n.js'
import { trx } from '../trx.js'

const SUBMIT = { get signin() { return tr('Iniciar sesión') }, get signup() { return tr('Crear cuenta') }, get reset() { return tr('Enviar enlace') } }

// Iniciar sesión, crear cuenta y recuperar contraseña. Las contraseñas solo viven en este formulario.
// moneyIn: moneda de los montos que ya hay en este navegador ('' si no hay): la cuenta nueva usa esa misma.
// start: 'signin' | 'signup', con qué se abre.
export default function AuthForm({ cloud, moneyIn = '', name = '', onName, region, onRegion, start = 'signin' }) {
  const [mode, setMode] = useState(start)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [alias, setAlias] = useState(name)
  const [username, setUsername] = useState('')
  const [currency, setCurrency] = useState(moneyIn)
  const [place, setPlace] = useState(region) // se guarda en el perfil, no en los datos de usuario de Supabase
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null) // { tone, text, resend }

  const go = (m) => { setMode(m); setMsg(null); setPassword(''); setRepeat('') }
  const act = async (fn) => {
    setBusy(true)
    setMsg(null)
    try { setMsg(await fn()) } finally { setBusy(false) }
  }
  const submit = (e) => {
    e.preventDefault()
    if (busy) return
    const bad = checkCredentials({ email, password, repeat, currency, username }, mode)
    if (bad) return setMsg({ tone: 'error', text: bad })
    const to = email.trim()
    act(async () => {
      if (mode === 'reset') {
        const r = await cloud.resetPassword(to)
        return r.ok ? { tone: 'ok', text: tr('Si ese correo tiene una cuenta, te llegará un enlace para elegir otra contraseña. Mira también en spam; si en unos minutos no llega, prueba de nuevo.') } : { tone: 'error', text: r.error }
      }
      const r = mode === 'signup' ? await cloud.signUp(to, password, currency, alias, username) : await cloud.signIn(to, password)
      if (r.ok && mode === 'signup' && alias.trim()) onName?.(alias) // si aquí ya había otro, vale el recién escrito
      if (r.ok && mode === 'signup' && place) onRegion?.(place)
      if (!r.ok) return { tone: 'error', text: r.error, resend: r.code === 'email_not_confirmed' }
      setPassword('')
      setRepeat('')
      return r.confirm ? { tone: 'ok', text: tr('Revisa tu correo y abre el enlace para confirmar la cuenta (mira también en spam). Si ya tenías una, no llegará nada: inicia sesión o recupera la contraseña.'), resend: true } : null
    })
  }
  const resend = () => act(async () => {
    const r = await cloud.resend(email.trim())
    return r.ok ? { tone: 'ok', text: tr('Si la cuenta está pendiente de confirmar, te llegará otro enlace. Si acabas de pedir uno, espera un minuto.') } : { tone: 'error', text: r.error }
  })

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {mode === 'reset'
        ? <p className="text-sm muted">{tr('Te enviaremos un enlace para elegir otra contraseña.')}</p>
        : <Segmented label={tr('Cuenta')} value={mode} onChange={go} options={[['signin', tr('Iniciar sesión')], ['signup', tr('Crear cuenta')]]} />}
      <label className="block space-y-1.5">
        <span className="text-xs muted">{tr('Correo')}</span>
        <input type="email" className={fieldCls} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoCapitalize="off" spellCheck={false} />
      </label>
      {mode !== 'reset' && <PasswordField key={mode} label={tr('Contraseña')} aria-describedby={mode === 'signup' ? 'password-rules' : undefined} value={password} onChange={setPassword} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />}
      {mode === 'signup' && (
        <>
          <PasswordRules id="password-rules" password={password} />
          <PasswordField label={tr('Repite la contraseña')} value={repeat} onChange={setRepeat} autoComplete="new-password" />
          <label className="block space-y-1.5">
            <span className="text-xs muted">{tr('Tu @username (único)')}</span>
            <input className={fieldCls} value={username} maxLength={40} autoCapitalize="off" autoComplete="off" spellCheck={false} placeholder={tr('@usuario')} onChange={(e) => setUsername(e.target.value)} />
            <span className="block text-xs muted">{tr('De 3 a {maxUsername}: letras minúsculas sin tilde, números y _. Se reserva al entrar por primera vez; si ya está ocupado, eliges otro.', { maxUsername: MAX_USERNAME })}</span>
            <span className="block text-xs muted">{trx('Es público: quien tenga sesión y lo escriba exacto verá <1>solo</1> tu @username, avatar, banner, nivel, racha global e insignias desbloqueadas. Puedes dejar de ser visible en Perfil cuando quieras.', { 1: (c) => <strong className="font-medium text-slate-700 dark:text-slate-300">{c}</strong> })}</span>
          </label>
          <label className="block space-y-1.5"><span className="text-xs muted">{tr(NAME_LABEL)}</span><NameInput value={alias} onChange={setAlias} /></label>
          <label className="block space-y-1.5">
            <span className="text-xs muted">{tr('Moneda principal')}</span>
            <Select label={tr('Moneda principal')} value={currency} disabled={!!moneyIn} onChange={setCurrency} options={[['', tr('Elige una…')], ...[...new Set([...CURRENCIES, moneyIn].filter(Boolean))].map((c) => [c, c])]} />
            <span className="block text-xs muted">{moneyIn ? tr('Tus montos de este navegador están en {moneyIn}: tu cuenta usará esa.', { moneyIn }) : tr('Tus totales de Finanzas se verán en ella. Después podrás registrar operaciones en otras.')}</span>
          </label>
          {onRegion && <><RegionPicker value={place} onChange={setPlace} /><p className="text-xs muted">{tr('Opcional: para tus alarmas y tu sueño. Es privado y se cambia en Ajustes.')}</p></>}
          <p className="text-xs muted">{trx('<1>Privacidad.</1> Tu nombre, hábitos, metas, finanzas, notas, diario, alimentación (tu peso y tus comidas), sueño, alarmas, país y zona horaria, y conversaciones con Dipas se guardarán, sin cifrar, en la base de datos (Supabase) del autor de AtomDip. Otros usuarios no pueden verlos (solo lo indicado en tu @username), pero quien administra el proyecto sí. Tus claves de IA no se suben nunca. Puedes borrar tus datos de la nube cuando quieras.', { 1: (c) => <strong className="font-medium text-slate-700 dark:text-slate-300">{c}</strong> })}</p>
        </>
      )}
      {msg && (
        <p className={`text-sm ${msg.tone === 'error' ? 'text-danger' : 'text-ok'}`} role={msg.tone === 'error' ? 'alert' : 'status'}>
          {msg.text} {msg.resend && <button type="button" disabled={busy} onClick={resend} className="underline underline-offset-2">{tr('Reenviar enlace')}</button>}
        </p>
      )}
      <div className="flex items-center justify-between gap-3">
        {mode === 'signin' ? <button type="button" className={linkBtn} onClick={() => go('reset')}>{tr('¿Olvidaste tu contraseña?')}</button>
          : mode === 'reset' ? <button type="button" className={linkBtn} onClick={() => go('signin')}>{tr('Volver')}</button> : <span />}
        <button type="submit" disabled={busy} className={primaryBtn}>{busy ? tr('Un momento…') : SUBMIT[mode]}</button>
      </div>
    </form>
  )
}

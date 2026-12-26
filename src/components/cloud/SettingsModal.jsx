import { useEffect, useState } from 'react'
import { checkPassword, syncError } from '../../lib/cloud/auth.js'
import { forgetLegacy, legacyFinance } from '../../lib/financeStorage.js'
import { downloadJson } from '../../lib/useStore.js'
import { summaryText } from '../../lib/cloud/document.js'
import { setTimeFormat, useTimeFormat } from '../../lib/useTime.js'
import Modal, { Segmented } from '../finance/Modal.jsx'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import NameField from '../NameField.jsx'
import { DailySwitch, VersesSwitch } from '../DailyCard.jsx'
import FeelSettings from '../FeelSettings.jsx'
import LanguageSettings from '../LanguageSettings.jsx'
import RegionSettings from '../sleep/RegionSettings.jsx'
import ThemeSettings from '../ThemeSettings.jsx'
import AuthForm from './AuthForm.jsx'
import PasswordField from './PasswordField.jsx'
import PasswordRules from './PasswordRules.jsx'
import StartOverModal from './StartOverModal.jsx'
import { dangerBtn, linkBtn, plainBtn, primaryBtn, syncLook } from './status.js'
import { tr, locale } from '../../lib/i18n.js'

const REASON = {
  get local() { return tr('Lo que había aquí antes de cargar la nube') },
  get cloud() { return tr('Lo que había en la nube antes de reemplazarlo') },
  get account() { return tr('Cambios sin subir al entrar otra cuenta') },
  get restore() { return tr('Lo que había antes de restaurar') },
  get purge() { return tr('Lo que había antes de borrar un año') },
  get reset() { return tr('Cambios sin subir de antes de empezar de 0') },
}
const when = (ms) => new Date(ms).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })

// Cerrar sesión: qué pasa con los datos de este navegador.
function SignOut({ cloud, onExport, onDone }) {
  const [unsynced, setUnsynced] = useState(null) // null = comprobando
  const [keys, setKeys] = useState(true)
  const [busy, setBusy] = useState(false)
  const paused = !!cloud.sync.choice // hay una pregunta abierta: lo de aquí puede ser de otra cuenta
  useEffect(() => { let on = true; cloud.prepareSignOut().then((r) => on && setUnsynced(r.unsynced)); return () => { on = false } }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const out = async (opts) => { setBusy(true); const r = await cloud.signOut(opts); onDone(r) }
  if (unsynced === null) return <p className="text-sm muted" role="status">{tr('Subiendo los últimos cambios…')}</p>
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-3.5 dark:border-ink-700">
      <p className="text-sm font-medium">{tr('¿Qué hacemos con los datos de este navegador?')}</p>
      {unsynced && <p className="text-sm text-warn" role="alert">{tr('Hay cambios que aún no están en la nube. Si quitas los datos de aquí, se perderán.')}{' '}<button type="button" className="underline underline-offset-2" onClick={onExport}>{tr('Descargar un respaldo')}</button></p>}
      <div className="space-y-1.5">
        <button type="button" disabled={busy} className={`${plainBtn} w-full`} onClick={() => out({})}>{tr('Cerrar sesión y dejarlos aquí')}</button>
        <p className="text-xs muted">{tr('Podrás seguir usándolos sin sesión. Cualquiera que abra este navegador los verá.')}</p>
      </div>
      {!paused && (
        <div className="space-y-1.5">
          <button type="button" disabled={busy} className={`${unsynced ? dangerBtn : plainBtn} w-full`} onClick={() => out({ wipe: true, wipeKeys: keys })}>{unsynced ? tr('Cerrar sesión y perder los cambios sin subir') : tr('Cerrar sesión y quitarlos de aquí')}</button>
          <p className="text-xs muted">{tr('Recomendado en equipos compartidos. Quita todos tus datos (también notas y diario) y las copias; lo subido sigue en tu cuenta.')}</p>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" className="check" checked={keys} onChange={(e) => setKeys(e.target.checked)} />{tr('Al quitarlos, borrar también mis claves de IA (no están en la nube)')}</label>
        </div>
      )}
      <button type="button" className={linkBtn} onClick={() => onDone(null)}>{tr('Cancelar')}</button>
    </div>
  )
}

function DeleteCloud({ cloud, onDone }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const go = async () => { setBusy(true); const r = await cloud.deleteCloud(); if (r.ok) onDone(); else { setBusy(false); setError(r.error) } }
  return (
    <div className="space-y-3 rounded-xl border border-danger/30 p-3.5">
      <p className="text-sm">{tr('Se borrarán de la nube todos tus datos: hábitos, metas, estadísticas, finanzas, notas, diario, alimentación, sueño, alarmas, conversaciones, perfil público con sus imágenes y lista de socios, y se cerrará la sesión. No se puede deshacer. Los datos de este navegador se quedan. Para eliminar también tu correo y tu cuenta, pídelo a quien administra AtomDip.')}</p>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" disabled={busy} className={plainBtn} onClick={() => onDone()}>{tr('Cancelar')}</button>
        <button type="button" disabled={busy} className={dangerBtn} onClick={go}>{busy ? tr('Borrando…') : tr('Borrar de la nube')}</button>
      </div>
    </div>
  )
}

function ChangePassword({ cloud, onDone }) {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    const bad = !current ? tr('Escribe tu contraseña actual.') : checkPassword(password, repeat)
    setError(bad)
    if (bad) return
    setBusy(true)
    const r = await cloud.changePassword(current, password)
    if (r.ok) return onDone()
    setBusy(false)
    setError(r.error)
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border border-slate-200 p-3.5 dark:border-ink-700">
      <input type="email" autoComplete="username" value={cloud.user.email} readOnly hidden />
      <PasswordField label={tr('Contraseña actual')} value={current} onChange={setCurrent} autoComplete="current-password" autoFocus />
      <PasswordField label={tr('Contraseña nueva')} value={password} onChange={setPassword} autoComplete="new-password" aria-describedby="password-rules" />
      <PasswordRules id="password-rules" password={password} />
      <PasswordField label={tr('Repítela')} value={repeat} onChange={setRepeat} autoComplete="new-password" />
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      <p className="text-xs muted">{tr('Se cerrará la sesión en tus otros dispositivos.')}</p>
      <div className="flex justify-end gap-2">
        <button type="button" disabled={busy} className={plainBtn} onClick={onDone}>{tr('Cancelar')}</button>
        <button type="submit" disabled={busy} className={primaryBtn}>{busy ? tr('Guardando…') : tr('Cambiar contraseña')}</button>
      </div>
    </form>
  )
}

function Account({ cloud, onExport }) {
  const [view, setView] = useState('main') // main | signout | password | delete
  const [error, setError] = useState('')
  const { sync, user } = cloud
  const look = syncLook(cloud)
  return (
    <div className="space-y-3">
      <p className="break-all text-sm">{user.email}</p>
      <p className="flex items-center gap-2 text-sm" role="status">
        <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${look.dot}`} />
        <span>{look.label}{sync.phase === 'synced' && sync.at ? <span className="muted"> · {new Date(sync.at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</span> : ''}</span>
      </p>
      {sync.error && <p className="text-sm text-warn">{syncError(sync.error)}</p>}
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      {view === 'main' && (
        <div className="flex flex-wrap items-center gap-2">
          {sync.choice
            ? <button type="button" className={primaryBtn} onClick={cloud.reopenChoice}>{tr('Elegir qué datos usar')}</button>
            : <button type="button" className={plainBtn} disabled={sync.phase === 'syncing'} onClick={cloud.syncNow}>{tr('Sincronizar ahora')}</button>}
          <button type="button" className={plainBtn} onClick={() => { setError(''); setView('password') }}>{tr('Cambiar contraseña')}</button>
          <button type="button" className={plainBtn} onClick={() => { setError(''); setView('signout') }}>{tr('Cerrar sesión')}</button>
          <button type="button" className="ml-auto text-xs text-danger hover:underline" onClick={() => setView('delete')}>{tr('Borrar mis datos de la nube')}</button>
        </div>
      )}
      {view === 'signout' && <SignOut cloud={cloud} onExport={onExport} onDone={(r) => { setView('main'); if (r?.error) setError(r.error) }} />}
      {view === 'password' && <ChangePassword cloud={cloud} onDone={() => setView('main')} />}
      {view === 'delete' && <DeleteCloud cloud={cloud} onDone={() => setView('main')} />}
    </div>
  )
}

function Backups({ cloud }) {
  const [msg, setMsg] = useState(null)
  const [asking, setAsking] = useState(null)
  if (!cloud.backups.length && !msg) return null
  const restore = async (b) => {
    setAsking(null)
    const r = await cloud.restoreBackup(b)
    setMsg(r.ok ? { tone: 'ok', text: tr('Copia restaurada.') } : { tone: 'error', text: r.error })
  }
  return (
    <section className="space-y-3 border-t border-slate-200 pt-4 dark:border-ink-700">
      <h3 className="text-sm font-medium">{tr('Copias de seguridad')}</h3>
      <p className="text-xs muted">{tr('Se guardan solas en este navegador antes de reemplazar datos (las 3 últimas).')}</p>
      {msg && <p className={`text-sm ${msg.tone === 'ok' ? 'text-ok' : 'text-danger'}`} role={msg.tone === 'ok' ? 'status' : 'alert'}>{msg.text}</p>}
      <ul className="space-y-2">
        {cloud.backups.map((b) => (
          <li key={b.id} className="rounded-xl border border-slate-200 p-3 text-sm dark:border-ink-700">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p>{REASON[b.reason] || tr('Copia')}</p>
                <p className="text-xs muted">{when(b.at)} · {summaryText(b.summary)}</p>
              </div>
              <HoldToDeleteButton className="icon-btn hover:!text-danger" onConfirm={() => cloud.removeBackup(b.id)} label={tr('Eliminar copia del {at}', { at: when(b.at) })} confirmText={tr('¿Eliminar esta copia?')} />
            </div>
            {asking === b.id
              ? <div className="mt-2 flex flex-wrap items-center gap-3"><span className="text-xs">{tr('Reemplaza los datos actuales (antes se guarda otra copia).')}</span><button type="button" className={linkBtn} onClick={() => restore(b)}>{tr('Confirmar')}</button><button type="button" className={linkBtn} onClick={() => setAsking(null)}>{tr('Cancelar')}</button></div>
              : <button type="button" className={`${linkBtn} mt-2`} onClick={() => { setMsg(null); setAsking(b.id) }}>{tr('Restaurar')}</button>}
          </li>
        ))}
      </ul>
    </section>
  )
}

// Finanzas tal como estaban antes de pasar de categorías a bloques y etiquetas.
function LegacyFinance() {
  const [raw, setRaw] = useState(legacyFinance)
  if (!raw) return null
  return (
    <section className="space-y-3 border-t border-slate-200 pt-4 dark:border-ink-700">
      <h3 className="text-sm font-medium">{tr('Finanzas antes de la actualización')}</h3>
      <p className="text-xs muted">{tr('Tus categorías pasaron a ser bloques y etiquetas. Aquí queda una copia de cómo estaban; si todo se ve bien, puedes eliminarla.')}</p>
      <div className="flex items-center gap-2">
        <button type="button" className={plainBtn} onClick={() => downloadJson('atomdip-finanzas-anteriores.json', raw)}>{tr('Descargar copia')}</button>
        <HoldToDeleteButton className="icon-btn hover:!text-danger" exitTarget={null} onConfirm={() => { forgetLegacy(); setRaw(null) }} label={tr('Eliminar la copia anterior de Finanzas')} confirmText={tr('¿Eliminar la copia anterior de Finanzas?')} />
      </div>
    </section>
  )
}

function TimeFormat() {
  const format = useTimeFormat()
  return (
    <section className="space-y-2 border-t border-slate-200 pt-4 dark:border-ink-700">
      <h3 className="text-sm font-medium">{tr('Formato de hora')}</h3>
      <Segmented label={tr('Formato de hora')} options={[['24', '15:00'], ['12', tr('3:00 p. m.')]]} value={format} onChange={setTimeFormat} />
      <p className="text-xs muted">{tr('Vale para este navegador. Al elegir una hora, el selector usa el formato de tu dispositivo.')}</p>
    </section>
  )
}

export function DailySettings() {
  return (
    <section className="space-y-2 border-t border-slate-200 pt-4 dark:border-ink-700">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h3 className="text-sm font-medium">{tr('Modos, detonantes y sabiduría diaria')}</h3>
        <DailySwitch />
      </div>
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h4 className="text-sm">{tr('Versículos bíblicos')}</h4>
        <VersesSwitch />
      </div>
      <p className="text-xs muted">{tr('Un modo, un detonante opcional (también al anotar gastos e insumos) y una frase o principio breve, con su fuente, según tu día. Todo se queda en este navegador: no se envía, no entra en los respaldos y se borra al empezar de 0. Se apaga y se enciende también desde Hoy; con sesión, eso vale en todos tus dispositivos.')} {tr('Los versículos (Reina-Valera de 1909) se pueden quitar aparte, solo en este navegador.')}</p>
    </section>
  )
}

export default function SettingsModal({ cloud, profile, moneyIn, onExport, onClose }) {
  const [starting, setStarting] = useState(false)
  return (
    <div data-cloud>
      <Modal title={tr('Ajustes')} onClose={onClose} behind={starting}>
        <section className="space-y-3">
          <h3 className="text-sm font-medium">{tr('Cuenta y sincronización')}</h3>
          {!cloud.available ? <p className="text-sm muted">{tr('La sincronización no está disponible en esta instalación. Tus datos viven solo en este navegador.')}</p>
            : cloud.user ? <Account cloud={cloud} onExport={onExport} />
              : (
                <>
                  <p className="text-sm muted">{tr('Opcional: solo el Perfil la necesita. Sin cuenta, todo sigue guardado solo en este navegador; con cuenta, también en la nube y en tus otros dispositivos.')}</p>
                  <AuthForm cloud={cloud} moneyIn={moneyIn} name={profile.name} onName={profile.saveName} region={profile.region} onRegion={profile.saveRegion} />
                </>
              )}
        </section>
        <section className="space-y-1 border-t border-slate-200 pt-4 dark:border-ink-700">
          <h3 className="text-sm font-medium">{tr('Tu nombre')}</h3>
          <NameField name={profile.name} onSave={profile.saveName} />
        </section>
        <LanguageSettings />
        <RegionSettings region={profile.region} onSave={profile.saveRegion} />
        <ThemeSettings />
        <FeelSettings />
        <TimeFormat />
        <DailySettings />
        <Backups cloud={cloud} />
        <LegacyFinance />
        <section className="space-y-3 border-t border-slate-200 pt-4 dark:border-ink-700">
          <h3 className="text-sm font-medium">{tr('Empezar de 0')}</h3>
          <p className="text-xs muted">{tr('Borra todo tu historial y vuelve al nivel 1. Tu perfil, tus insignias y tus socios se conservan.')}</p>
          <button type="button" className={dangerBtn} onClick={() => setStarting(true)}>{tr('Empezar de 0…')}</button>
        </section>
      </Modal>
      {starting && <StartOverModal cloud={cloud} onBackup={onExport} onClose={(done) => { setStarting(false); if (done === true) onClose() }} />}
    </div>
  )
}

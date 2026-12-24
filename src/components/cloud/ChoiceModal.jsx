import { useState } from 'react'
import { SECTION_LABEL, summaryText } from '../../lib/cloud/document.js'
import { syncError } from '../../lib/cloud/auth.js'
import Modal from '../finance/Modal.jsx'
import { linkBtn, primaryBtn, plainBtn } from './status.js'
import { locale, tr } from '../../lib/i18n.js'

const when = (iso) => new Date(iso).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })
const names = (sections) => sections.map((s) => SECTION_LABEL[s]).join(tr(' y '))

// Texto y botones de cada pregunta (ver engine.js). `main`: opción destacada.
function copy(c, email) {
  if (c.kind === 'first') return {
    title: tr('¿Qué datos usamos?'),
    text: tr('Iniciaste sesión como {email} y este navegador ya tiene datos.', { email }),
    local: tr('Subir datos de este navegador a mi cuenta'),
    cloud: tr('Cargar los datos de la nube'),
    warn: c.resetAt ? tr('En tu cuenta empezaste de 0 el {resetAt}. Si subes los datos de este navegador, reemplazarán a los de ahora; no vuelven a dar XP.', { resetAt: when(c.resetAt) }) : '',
    note: c.cloudEmpty ? tr('Tu cuenta aún está vacía.') : tr('Los datos que no elijas se guardan como copia en este navegador (Ajustes › Copias de seguridad).'),
    main: c.cloudEmpty ? 'local' : null,
  }
  if (c.kind === 'conflict') return {
    title: tr('Hay cambios en dos sitios'),
    text: tr('{names}: cambió aquí y también en otro dispositivo. Elige cuál se queda.', { names: names(c.sections) }),
    local: tr('Quedarme con lo de este navegador'),
    cloud: tr('Usar lo de la nube'),
    note: tr('Lo demás se une solo. Lo que no elijas se guarda como copia en este navegador (Ajustes › Copias de seguridad).'),
  }
  if (c.kind === 'emptied') return {
    title: tr('Este navegador se quedó sin datos'),
    text: tr('Los borraste o se dañaron, pero tu cuenta aún los tiene.'),
    local: tr('Dejar la nube igual que este navegador'),
    cloud: tr('Recuperar los datos de la nube'),
    note: tr('Si cambias la nube, sus datos se guardan antes como copia en este navegador.'),
    main: 'cloud',
  }
  if (c.kind === 'gone') return {
    title: tr('Los datos de la nube ya no están'),
    text: tr('Se borraron desde otro dispositivo. Los de este navegador siguen aquí.'),
    local: tr('Volver a subirlos'),
    note: tr('Si no quieres tenerlos en la nube, cierra la sesión.'),
  }
  return {
    title: tr('Estos datos son de otra cuenta'),
    text: tr('Iniciaste sesión como {email}, pero lo guardado en este navegador es de otra cuenta. No se subirá a la tuya.', { email }),
    cloud: c.cloudEmpty ? tr('Empezar con mi cuenta vacía') : tr('Cargar los datos de mi cuenta'),
    note: c.unsynced ? tr('Los datos de la otra cuenta tienen cambios sin subir: quedarán como copia en este navegador, visible solo al entrar con ella.') : tr('Los datos de la otra cuenta ya están en su nube.'),
    main: 'cloud',
  }
}

export default function ChoiceModal({ cloud, onExport }) {
  const c = cloud.sync.choice
  const t = copy(c, cloud.user?.email || tr('tu cuenta'))
  const [busy, setBusy] = useState(false)
  const [keys, setKeys] = useState(true)
  const foreign = c.kind === 'foreign'
  const pick = async (p) => {
    setBusy(true)
    try { await cloud.resolve(p, { wipeKeys: foreign && keys }) } finally { setBusy(false) }
  }
  const later = () => { if (!busy) cloud.dismissChoice() }
  const btn = (p) => (t.main === p ? primaryBtn : plainBtn)
  const Side = ({ title, text, sub }) => (
    <div className="rounded-xl border border-slate-200 p-3 dark:border-ink-700">
      <p className="text-xs muted">{title}</p>
      <p className="mt-1 text-sm">{text}</p>
      {sub && <p className="mt-1 text-xs muted">{sub}</p>}
    </div>
  )
  return (
    <div data-cloud>
      <Modal title={t.title} onClose={later}>
        <p className="text-sm">{t.text}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Side title={tr('En este navegador')} text={foreign ? tr('Datos de otra cuenta') : summaryText(c.local)} />
          <Side title={tr('En la nube')} text={summaryText(c.cloud)} sub={c.cloudAt && tr('Guardado: {cloudAt}', { cloudAt: when(c.cloudAt) })} />
        </div>
        {t.warn && <p className="text-sm text-warn">{t.warn}</p>}
        <p className="text-xs muted">{t.note}</p>
        {foreign && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="check" checked={keys} onChange={(e) => setKeys(e.target.checked)} />{tr('Borrar también las claves de IA guardadas aquí')}</label>
        )}
        {cloud.sync.error && <p className="text-sm text-danger" role="alert">{syncError(cloud.sync.error)}</p>}
        <div className="flex flex-col gap-2">
          {t.local && <button type="button" disabled={busy} onClick={() => pick('local')} className={btn('local')}>{t.local}</button>}
          {t.cloud && <button type="button" disabled={busy || (c.kind === 'first' && c.cloudEmpty)} onClick={() => pick('cloud')} className={btn('cloud')}>{t.cloud}</button>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {foreign ? <span /> : <button type="button" className={linkBtn} onClick={onExport}>{tr('Descargar un respaldo antes')}</button>}
          <span className="flex gap-4">
            <button type="button" className={linkBtn} disabled={busy} onClick={() => cloud.signOut()}>{tr('Cerrar sesión')}</button>
            <button type="button" className={linkBtn} disabled={busy} onClick={later}>{tr('Ahora no')}</button>
          </span>
        </div>
        <p className="text-xs muted">{tr('Mientras no elijas, no se cambia nada, ni aquí ni en la nube.')}</p>
      </Modal>
    </div>
  )
}

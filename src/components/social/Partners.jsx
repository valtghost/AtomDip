import { useState } from 'react'
import { Search, UserMinus, UserPlus } from 'lucide-react'
import ProfileFrame from '../ProfileFrame.jsx'
import { BadgeBar } from '../Showcase.jsx'
import PublicProfile from './PublicProfile.jsx'
import Modal, { Field, fieldCls } from '../finance/Modal.jsx'
import { dangerBtn, linkBtn, plainBtn, primaryBtn } from '../cloud/status.js'
import { useImage, useRemote } from './images.js'
import { normalizeUsername, usernameError } from '../../lib/social/username.js'
import { tr } from '../../lib/i18n.js'

const SHOWN = 12
const btn = 'inline-flex items-center gap-1.5'

export default function Partners({ social }) {
  const { partners } = social
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null) // { ok, text }
  const [open, setOpen] = useState(null) // ficha a la vista
  const [asking, setAsking] = useState('') // @username por eliminar
  const [all, setAll] = useState(false)
  const act = async (fn) => { setBusy(true); setMsg(null); try { return await fn() } finally { setBusy(false) } }

  const search = (e) => {
    e.preventDefault()
    const name = normalizeUsername(text)
    const bad = usernameError(name)
    if (bad && !/disponible/.test(bad)) return setMsg({ ok: false, text: bad })
    act(async () => {
      const r = await social.find(name)
      if (!r.ok) setMsg({ ok: false, text: r.error })
      else if (r.data) setOpen(r.data)
      else setMsg({ ok: false, text: tr('Nadie tiene un perfil público con @{name}.', { name }) })
    })
  }
  const add = (name) => act(async () => { const r = await social.add(name); setMsg(r.ok ? { ok: true, text: tr('Agregaste a @{name}.', { name }) } : { ok: false, text: r.error }); setOpen(null) })
  const drop = (name) => act(async () => { const r = await social.drop(name); setAsking(''); setOpen(null); setMsg(r.ok ? { ok: true, text: tr('Eliminaste a @{name} de tus socios.', { name }) } : { ok: false, text: r.error }) })
  const isMine = (name) => social.me?.username === name
  const isPartner = (name) => partners.some((p) => p.username === name)

  return (
    <div className="card space-y-4 px-4 py-4">
      <form onSubmit={search} noValidate role="search" className="space-y-2">
        <Field label={tr('Buscar por @username exacto')}>
          <span className="flex gap-2">
            <input className={fieldCls} value={text} maxLength={40} autoCapitalize="off" autoComplete="off" spellCheck={false} placeholder={tr('@usuario')} onChange={(e) => { setText(e.target.value); setMsg(null) }} />
            <button type="submit" disabled={busy} className={`${primaryBtn} ${btn} shrink-0`}><Search size={16} aria-hidden="true" />{tr('Buscar')}</button>
          </span>
        </Field>
        {msg && <p role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? 'text-ok' : 'text-danger'}`}>{msg.text}</p>}
      </form>
      {partners.length ? (
        <ul className="divide-y divide-slate-200/70 dark:divide-ink-700/60">
          {partners.slice(0, all ? partners.length : SHOWN).map((p) => (
            <li key={p.username} className="flex items-center gap-2 py-2">
              <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg text-left" onClick={() => setOpen(p)}>
                <Avatar card={p} download={social.download} />
                <span className="min-w-0"><span className="block truncate text-sm font-medium">@{p.username}</span><span className="block text-xs muted">{tr('Nivel {level} · racha de {streak}', { level: p.level, streak: p.streak })}</span>{p.badges.length > 0 && <span className="mt-1 block"><BadgeBar ids={p.badges} max={3} plain /></span>}</span>
              </button>
              <button type="button" className="icon-btn shrink-0 hover:!text-danger" aria-label={tr('Eliminar a @{username} de tus socios', { username: p.username })} title={tr('Eliminar socio')} onClick={() => setAsking(p.username)}><UserMinus size={16} /></button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm muted">{tr('Aún no tienes socios. Busca a alguien por su @username para ver su perfil y agregarlo.')}</p>}
      {partners.length > SHOWN && <button type="button" className={`${linkBtn} min-h-9`} onClick={() => setAll(!all)}>{all ? tr('Ver menos') : tr('Ver los {length}', { length: partners.length })}</button>}
      <p className="text-xs muted">{tr('Tu lista es privada. Agregar a alguien no le avisa ni le pide permiso, y no le muestra nada tuyo. Si borra su perfil público, desaparece de tu lista.')}</p>

      {open && !asking && (
        <Modal title={tr('Perfil')} onClose={() => setOpen(null)}>
          <PublicProfile card={open} download={social.download}
            actions={isMine(open.username) ? <p className="text-sm muted">{tr('Así te ven otras personas.')}</p>
              : isPartner(open.username) ? <button type="button" className={`${dangerBtn} ${btn}`} onClick={() => setAsking(open.username)}><UserMinus size={16} aria-hidden="true" />{tr('Eliminar socio')}</button>
                : <button type="button" disabled={busy} className={`${primaryBtn} ${btn}`} onClick={() => add(open.username)}><UserPlus size={16} aria-hidden="true" />{tr('Agregar socio')}</button>} />
        </Modal>
      )}
      {asking && (
        <Modal title={tr('¿Eliminar a @{asking}?', { asking })} onClose={() => setAsking('')}
          footer={<div className="flex justify-end gap-2"><button type="button" className={plainBtn} onClick={() => setAsking('')}>{tr('Cancelar')}</button><button type="button" disabled={busy} className={dangerBtn} onClick={() => drop(asking)}>{tr('Eliminar socio')}</button></div>}>
          <p className="text-sm">{tr('Sale de tu lista. No se le avisa y puedes volver a agregarlo cuando quieras.')}</p>
        </Modal>
      )}
    </div>
  )
}

function Avatar({ card, download }) {
  return <ProfileFrame level={card.level} photo={useImage(useRemote(card.avatar, download), true)} size={44} />
}

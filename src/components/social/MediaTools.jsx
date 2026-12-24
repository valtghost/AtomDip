import { useRef, useState } from 'react'
import { Camera, ImagePlus, Trash2 } from 'lucide-react'
import Menu, { MenuItem } from '../Menu.jsx'
import Modal from '../finance/Modal.jsx'
import { dangerBtn, plainBtn } from '../cloud/status.js'
import { HEAVY_GIF, MAX_GIF, MB } from '../../lib/social/media.js'
import { tr } from '../../lib/i18n.js'

const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif'
const WHAT = { avatar: { get set() { return tr('Avatar guardado.') }, get gone() { return tr('Avatar quitado.') }, get ask() { return tr('¿Quitar tu avatar?') } }, banner: { get set() { return tr('Banner guardado.') }, get gone() { return tr('Banner quitado.') }, get ask() { return tr('¿Quitar tu banner?') } } }

// Botón «Editar» sobre el banner, con lo de avatar y banner. onMessage: { tone: 'ok' | 'warn' | 'error', text }
export default function MediaTools({ social, has, signedIn, onMessage }) {
  const inputs = { avatar: useRef(null), banner: useRef(null) }
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState('')
  const pick = (kind) => async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    onMessage(null)
    const r = await social.pick(kind, file)
    setBusy(false)
    if (!r.ok) return onMessage({ tone: 'error', text: r.error })
    const heavy = r.gif && r.size > HEAVY_GIF
    onMessage({ tone: heavy ? 'warn' : 'ok', text: heavy ? tr('{set} Es un GIF pesado ({size} MB): puede tardar en cargar y gastar datos de quien lo vea.', { set: WHAT[kind].set, size: (r.size / MB).toFixed(1) }) : WHAT[kind].set })
  }
  const remove = async () => { const kind = asking; setAsking(''); const r = await social.remove(kind); onMessage(r.ok ? { tone: 'ok', text: WHAT[kind].gone } : { tone: 'error', text: r.error }) }
  return (
    <>
      <Menu label={tr('Editar avatar y banner')} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium hover:bg-slate-100 dark:border-ink-600 dark:bg-ink-900 dark:hover:bg-ink-700" icon={<><Camera size={16} aria-hidden="true" />{busy ? tr('Preparando…') : tr('Editar')}</>}>
        {(close) => (
          <>
            <MenuItem icon={<Camera size={16} />} onClick={() => { close(); inputs.avatar.current.click() }}>{has.avatar ? tr('Cambiar avatar') : tr('Subir avatar')}</MenuItem>
            {has.avatar && <MenuItem icon={<Trash2 size={16} />} onClick={() => { close(); setAsking('avatar') }}>{tr('Quitar avatar')}</MenuItem>}
            <MenuItem icon={<ImagePlus size={16} />} onClick={() => { close(); inputs.banner.current.click() }}>{has.banner ? tr('Cambiar banner') : tr('Subir banner')}</MenuItem>
            {has.banner && <MenuItem icon={<Trash2 size={16} />} onClick={() => { close(); setAsking('banner') }}>{tr('Quitar banner')}</MenuItem>}
            <p className="px-2.5 pb-1.5 pt-1 text-xs muted">{tr('PNG, JPG, WebP o GIF (hasta {avatar} MB el avatar y {banner} MB el banner). El banner se ajusta a 3:1.', { avatar: MAX_GIF.avatar / MB, banner: MAX_GIF.banner / MB })}</p>
          </>
        )}
      </Menu>
      <input ref={inputs.avatar} type="file" accept={ACCEPT} className="hidden" onChange={pick('avatar')} aria-label={tr('Elegir avatar')} />
      <input ref={inputs.banner} type="file" accept={ACCEPT} className="hidden" onChange={pick('banner')} aria-label={tr('Elegir banner')} />
      {asking && (
        <Modal title={WHAT[asking].ask} onClose={() => setAsking('')}
          footer={<div className="flex justify-end gap-2"><button type="button" className={plainBtn} onClick={() => setAsking('')}>{tr('Cancelar')}</button><button type="button" className={dangerBtn} onClick={remove}>{tr('Quitar')}</button></div>}>
          <p className="text-sm">{social.me || (signedIn && asking === 'avatar') ? social.me ? tr('Se quita de tu perfil en todos tus dispositivos y del público. Puedes subir otro cuando quieras.') : tr('Se quita de tu perfil en todos tus dispositivos. Puedes subir otro cuando quieras.') : social.me ? tr('Se quita de tu perfil y del público. Puedes subir otro cuando quieras.') : tr('Se quita de tu perfil. Puedes subir otro cuando quieras.')}</p>
        </Modal>
      )}
    </>
  )
}

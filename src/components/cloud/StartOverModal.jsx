import { useState } from 'react'
import { Check, Download, Trash2 } from 'lucide-react'
import Modal, { fieldCls } from '../finance/Modal.jsx'
import { confirmWord, confirms, ERASED, KEPT } from '../../lib/reset.js'
import { dangerBtn, plainBtn } from './status.js'
import { tr } from '../../lib/i18n.js'

const TEXT = {
  get title() { return tr('Empezar de 0') }, get sure() { return tr('¿Seguro que quieres empezar de 0?') },
  get erased() { return tr('Se borra') }, get kept() { return tr('Se conserva') }, get diary() { return tr('Notas y diario') },
  get alsoNotes() { return tr('Borrar también notas y diario') },
  get backup() { return tr('Descarga antes un respaldo: es la única forma de recuperar los datos.') }, get download() { return tr('Descargar respaldo') }, get downloaded() { return tr('Respaldo descargado') },
  get imported() { return tr('Si lo importas más adelante, vuelven los datos, pero no el nivel ni la XP.') },
  get last() { return tr('Última advertencia: todo tu historial se borra ahora mismo y no se puede deshacer.') },
  get noBackup() { return tr('No has descargado un respaldo.') },
  get synced() { return tr('También se borra en tu cuenta y en tus otros dispositivos en cuanto se conecten. Lo que tengan sin subir no se une: queda como copia en ese dispositivo.') },
  get pending() { return tr('Los datos de este navegador son de una cuenta con la sesión cerrada: al volver a entrar se borrarán también en ella.') },
  get word() { return tr('Escribe {confirmWord} para confirmar', { confirmWord: confirmWord() }) },
  get next() { return tr('Continuar') }, get back() { return tr('Volver') }, get cancel() { return tr('Cancelar') }, get go() { return tr('Borrar y empezar de 0') }, get busy() { return tr('Borrando…') },
}

function Items({ title, list, icon: Icon, tone }) {
  return (
    <div className="space-y-1.5">
      <h3 className="text-sm font-medium">{title}</h3>
      <ul className="space-y-1 text-sm">
        {list.map((x) => <li key={x} className="flex gap-2"><Icon size={14} className={`mt-1 shrink-0 ${tone}`} aria-hidden="true" /><span className="min-w-0">{x}</span></li>)}
      </ul>
    </div>
  )
}

// Dos pasos: qué se borra y qué queda (con el respaldo a mano) y, después, escribir la palabra. onBackup(): descarga el respaldo.
export default function StartOverModal({ cloud, onBackup, onClose }) {
  const [step, setStep] = useState(1)
  const [notes, setNotes] = useState(false)
  const [saved, setSaved] = useState(false)
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const close = () => { if (!busy) onClose() }
  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    if (step === 1) return setStep(2)
    if (!confirms(word)) return
    setBusy(true)
    setError('')
    const r = await cloud.startOver({ word, notes })
    if (r.ok) return onClose(true)
    setBusy(false)
    setError(r.error)
  }
  return (
    <div data-cloud>
      <Modal title={step === 1 ? TEXT.title : TEXT.sure} onClose={close} onSubmit={submit}>
        {step === 1 ? (
          <>
            <Items title={TEXT.erased} list={notes ? [...ERASED.map((x) => tr(x)), TEXT.diary] : ERASED.map((x) => tr(x))} icon={Trash2} tone="text-danger" />
            <Items title={TEXT.kept} list={notes ? KEPT.map((x) => tr(x)) : [...KEPT.map((x) => tr(x)), TEXT.diary]} icon={Check} tone="text-ok" />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="check check-danger" checked={notes} onChange={(e) => setNotes(e.target.checked)} />{TEXT.alsoNotes}
            </label>
            <div className="space-y-2 rounded-xl bg-slate-100 p-3 dark:bg-ink-800">
              <p className="text-sm">{TEXT.backup}</p>
              <button type="button" className={`${plainBtn} inline-flex items-center gap-1.5`} onClick={() => { onBackup(); setSaved(true) }}><Download size={14} aria-hidden="true" />{TEXT.download}</button>
              <p className="text-xs muted" role="status">{saved ? `${TEXT.downloaded}. ` : ''}{TEXT.imported}</p>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm font-medium text-danger">{TEXT.last}</p>
            {!saved && <p className="text-sm text-warn">{TEXT.noBackup}</p>}
            {cloud.user ? <p className="text-sm muted">{TEXT.synced}</p> : cloud.known && <p className="text-sm muted">{TEXT.pending}</p>}
            <label className="block space-y-1.5">
              <span className="text-xs muted">{TEXT.word}</span>
              <input autoFocus className={fieldCls} value={word} maxLength={20} autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={(e) => setWord(e.target.value)} />
            </label>
          </>
        )}
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={busy} className={plainBtn} onClick={step === 1 ? close : () => { setStep(1); setWord(''); setError('') }}>{step === 1 ? TEXT.cancel : TEXT.back}</button>
          <button type="submit" disabled={busy || (step === 2 && !confirms(word))} className={dangerBtn}>{step === 1 ? TEXT.next : busy ? TEXT.busy : TEXT.go}</button>
        </div>
      </Modal>
    </div>
  )
}

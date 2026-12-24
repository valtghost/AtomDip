import { useState } from 'react'
import { Check, Download, Trash2 } from 'lucide-react'
import Modal, { fieldCls } from '../finance/Modal.jsx'
import { CONFIRM_WORD, confirms, ERASED, KEPT } from '../../lib/reset.js'
import { dangerBtn, plainBtn } from './status.js'

const TEXT = {
  title: 'Empezar de 0', sure: '¿Seguro que quieres empezar de 0?',
  erased: 'Se borra', kept: 'Se conserva', diary: 'Notas y diario',
  alsoNotes: 'Borrar también notas y diario',
  backup: 'Descarga antes un respaldo: es la única forma de recuperar los datos.', download: 'Descargar respaldo', downloaded: 'Respaldo descargado',
  imported: 'Si lo importas más adelante, vuelven los datos, pero no el nivel ni la XP.',
  last: 'Última advertencia: todo tu historial se borra ahora mismo y no se puede deshacer.',
  noBackup: 'No has descargado un respaldo.',
  synced: 'También se borra en tu cuenta y en tus otros dispositivos en cuanto se conecten. Lo que tengan sin subir no se une: queda como copia en ese dispositivo.',
  pending: 'Los datos de este navegador son de una cuenta con la sesión cerrada: al volver a entrar se borrarán también en ella.',
  word: `Escribe ${CONFIRM_WORD} para confirmar`,
  next: 'Continuar', back: 'Volver', cancel: 'Cancelar', go: 'Borrar y empezar de 0', busy: 'Borrando…',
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
            <Items title={TEXT.erased} list={notes ? [...ERASED, TEXT.diary] : ERASED} icon={Trash2} tone="text-danger" />
            <Items title={TEXT.kept} list={notes ? KEPT : [...KEPT, TEXT.diary]} icon={Check} tone="text-ok" />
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

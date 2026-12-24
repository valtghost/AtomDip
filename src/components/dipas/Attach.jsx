import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUp, ImageIcon, Mic, RotateCcw, Square, X } from 'lucide-react'
import { createRecorder } from '../../lib/dipas/media/audio.js'
import { IMAGE_TYPES, MAX_AUDIO_MS, MediaError, shrinkImage } from '../../lib/dipas/media/files.js'
import { tr } from '../../lib/i18n.js'
import { trx } from '../trx.js'

// Voz y foto del chat de Dipas. El archivo solo existe aquí, en memoria, hasta enviarlo o cancelarlo; al cerrar el
// panel se suelta el micrófono y se libera la vista previa (URL.revokeObjectURL).
// item: null | { type: 'notice', kind } | { type: 'asking' } | { type: 'rec', ms } | { type: 'loading' }
//   | { type: 'clip', blob, url, ms } | { type: 'image', blob, url }
export function useAttach({ dipas, onError, onText }) {
  const [item, setItem] = useState(null)
  const recorder = useRef(null)
  const url = useRef('')
  const turn = useRef(0) // descarta lo que termine después de cancelar o cerrar
  const fileRef = useRef(null)

  const drop = useCallback(() => {
    turn.current += 1
    recorder.current?.cancel()
    recorder.current = null
    if (url.current) URL.revokeObjectURL(url.current)
    url.current = ''
  }, [])
  const reset = useCallback(() => { drop(); setItem(null) }, [drop])
  useEffect(() => drop, [drop])

  const hold = (type, blob, extra) => {
    url.current = URL.createObjectURL(blob)
    setItem({ type, blob, url: url.current, ...extra })
  }
  const failed = (e) => { reset(); onError(e instanceof MediaError ? e.message : tr('No se pudo preparar el archivo.')) }

  const record = () => {
    drop()
    onError('')
    setItem({ type: 'asking' })
    recorder.current = createRecorder({
      onStart: () => setItem({ type: 'rec', ms: 0 }),
      onTick: (ms) => setItem((i) => (i?.type === 'rec' ? { ...i, ms } : i)),
      onDone: ({ blob, ms }) => hold('clip', blob, { ms }),
      onError: failed,
    })
    recorder.current.start()
  }
  const pickFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // elegir otra vez la misma foto también cuenta
    if (!file) return
    drop()
    onError('')
    const mine = turn.current
    setItem({ type: 'loading' })
    try {
      const blob = await shrinkImage(file)
      if (mine === turn.current) hold('image', blob)
    } catch (err) {
      if (mine === turn.current) failed(err)
    }
  }
  const go = (kind) => (kind === 'audio' ? record() : fileRef.current?.click())
  // El permiso del micrófono y el selector de fotos salen solo al pulsar, y antes va el aviso (una vez por tipo).
  const begin = (kind) => {
    if (!dipas.media.ok) return onError(dipas.media.line)
    if (dipas.needsNotice) return onError(tr('Antes de enviar, elige arriba: usar Gemini o usar Local.'))
    if (kind === 'image' && dipas.hasPending) return onError(tr('Confirma o cancela la propuesta antes de enviar una foto.'))
    onError('')
    if (dipas.mediaOk[kind]) go(kind)
    else setItem({ type: 'notice', kind })
  }
  const accept = () => {
    const { kind } = item
    dipas.acceptMedia(kind)
    setItem(null)
    go(kind)
  }
  // Solo se suelta el archivo si llegó: si falla, queda para reintentar.
  const send = async (caption, opts) => {
    const mine = turn.current
    onError('')
    const r = item.type === 'clip' ? await dipas.sendAudio(item.blob, opts) : await dipas.sendImage(item.blob, caption)
    if (mine !== turn.current) return false
    if (r.error) onError(r.error)
    if (r.ok || r.text) reset()
    if (r.text) onText(r.text)
    return r.ok
  }
  return { item, begin, accept, record, stop: () => recorder.current?.stop(), reset, send, fileRef, pickFile }
}

export const FileInput = ({ attach }) => <input ref={attach.fileRef} type="file" accept={IMAGE_TYPES.join(',')} onChange={attach.pickFile} className="hidden" tabIndex={-1} aria-hidden="true" />

const clock = (ms) => `0:${String(Math.floor(ms / 1000)).padStart(2, '0')}`
const quiet = 'inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm muted hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-ink-700'
const main = 'inline-flex h-10 items-center gap-1.5 rounded-xl btn-primary px-3 text-sm font-medium disabled:opacity-40'

function MediaNotice({ kind, viaProxy, onAccept, onCancel }) {
  const voice = kind === 'audio'
  return (
    <div role="region" aria-label={voice ? tr('Aviso sobre tu voz') : tr('Aviso sobre tus fotos')} className="space-y-2 rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm">
      <p>
        {voice
          ? viaProxy ? tr('Tu grabación va a Google por el servidor del autor de AtomDip para transcribirla.') : tr('Tu grabación va a Google para transcribirla.')
          : viaProxy ? tr('La foto va a Google por el servidor del autor de AtomDip para leer el horario.') : tr('La foto va a Google para leer el horario.')}{' '}
        {tr('En la capa gratuita, Google puede usarla para mejorar sus productos y personas pueden revisarla.')}{' '}
        {voice ? tr('Tu voz es un dato personal: no dictes nada sensible.') : tr('Tapa o recorta tu nombre y tu código si aparecen.')}
      </p>
      <p className="text-xs muted">{voice ? tr('AtomDip no guarda el audio, solo el texto.') : tr('AtomDip no guarda la foto, solo lo que confirmes.')}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" autoFocus onClick={onAccept} className="rounded-lg btn-primary px-3 py-2 text-sm font-medium">{voice ? tr('Entendido, grabar') : tr('Entendido, elegir foto')}</button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100 dark:border-ink-600 dark:hover:bg-ink-700">{tr('Cancelar')}</button>
      </div>
    </div>
  )
}

// Lo que ocupa el sitio del campo de texto mientras se graba o se revisa la grabación.
export function VoiceBar({ attach, dipas, onSend }) {
  const { item } = attach
  if (item.type === 'notice') return <MediaNotice kind={item.kind} viaProxy={dipas.viaProxy} onAccept={attach.accept} onCancel={attach.reset} />
  const cancel = <button type="button" onClick={attach.reset} className={quiet}><X size={16} aria-hidden="true" />{tr('Cancelar')}</button>
  if (item.type === 'asking') return <div className="flex flex-wrap items-center justify-between gap-2"><p role="status" className="px-1 text-sm muted">{tr('Permite el micrófono…')}</p>{cancel}</div>
  if (item.type === 'rec') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 px-1 text-sm">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-danger" aria-hidden="true" />
          <span role="status">{trx('Grabando<1>, máximo {maxAudioMs} segundos</1>', { maxAudioMs: MAX_AUDIO_MS / 1000, 1: (c) => <span className="sr-only">{c}</span> })}</span>
          <span className="tabular-nums muted" aria-hidden="true">{clock(item.ms)} / {clock(MAX_AUDIO_MS)}</span>
        </p>
        <span className="flex gap-1">{cancel}<button type="button" autoFocus onClick={attach.stop} className={main}><Square size={12} fill="currentColor" aria-hidden="true" />{tr('Listo')}</button></span>
      </div>
    )
  }
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Mic size={16} className="shrink-0 muted" aria-hidden="true" />
        <audio controls src={item.url} aria-label={tr('Tu grabación, {n} segundos', { n: Math.round(item.ms / 1000) })} className="h-9 w-full min-w-0" />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-1">
        {dipas.busy ? <button type="button" onClick={dipas.stop} className={quiet}><Square size={12} fill="currentColor" aria-hidden="true" />{tr('Detener')}</button> : (
          <>
            {cancel}
            <button type="button" onClick={attach.record} className={quiet}><RotateCcw size={14} aria-hidden="true" />{tr('Repetir')}</button>
            <button type="button" autoFocus onClick={onSend} className={main}><ArrowUp size={16} strokeWidth={2.5} aria-hidden="true" />{tr('Enviar')}</button>
          </>
        )}
      </div>
    </div>
  )
}

// Foto elegida, encima del campo de texto (que sirve para añadir una nota).
export function ImageChip({ attach, busy }) {
  const { item } = attach
  const [broken, setBroken] = useState('')
  return (
    <div className="mb-2 flex items-center gap-3 rounded-xl border border-slate-200 p-2 text-xs dark:border-ink-700">
      {item.type === 'loading' ? <p role="status" className="flex-1 px-1 py-1 muted">{tr('Preparando la foto…')}</p> : (
        <>
          {broken === item.url
            ? <span role="img" aria-label={tr('Foto que vas a enviar, sin vista previa')} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 muted dark:bg-ink-800"><ImageIcon size={18} /></span>
            : <img src={item.url} alt={tr('Foto que vas a enviar')} className="h-12 w-12 shrink-0 rounded-lg bg-slate-100 object-cover dark:bg-ink-800" onError={() => setBroken(item.url)} />}
          <p className="min-w-0 flex-1 muted">{busy ? tr('Leyendo la foto…') : tr('Solo fotos de horarios, cronogramas o mallas.')}</p>
        </>
      )}
      <button type="button" onClick={attach.reset} disabled={busy} className="icon-btn shrink-0 disabled:opacity-40" aria-label={tr('Quitar la foto')}><X size={16} /></button>
    </div>
  )
}

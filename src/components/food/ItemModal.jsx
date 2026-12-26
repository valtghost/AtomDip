import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Camera } from 'lucide-react'
import TopModal from '../TopModal.jsx'
import { plainBtn, primaryBtn } from '../cloud/status.js'
import { Field, fieldCls, ModalFooter } from '../finance/Modal.jsx'
import { IMAGE_TYPES, MediaError, shrinkImage } from '../../lib/dipas/media/files.js'
import { itemError, MAX_NAME, mismatch, numOf } from '../../lib/food.js'
import { fmtDec, tr } from '../../lib/i18n.js'
import { kcal } from './FoodParts.jsx'
import AwarenessPicker from '../AwarenessPicker.jsx'
import { markOf, setMark } from '../../awareness/marks.js'

const NUMS = ['kcal', 'protein', 'carbs', 'fat']
const text = (n) => (n == null ? '' : fmtDec(n))
const fields = (i) => ({ name: i?.name || '', ...Object.fromEntries(NUMS.map((k) => [k, text(i?.[k])])) })

// Añadir o corregir un insumo de hoy. Una foto solo rellena este formulario: nada se guarda hasta pulsar Registrar.
// ids: insumos que existen, para soltar las notas de los eliminados.
export default function ItemModal({ item, ids = [], dipas, onSave, onClose }) {
  const [f, setF] = useState(() => fields(item))
  const [from, setFrom] = useState(null) // borrador de la foto: { value, portions }
  const [view, setView] = useState('form') // 'form' | 'notice' | 'photo'
  const [photo, setPhoto] = useState(null) // { blob, url }
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [marked] = useState(() => markOf('food', item?.id))
  const [trigger, setTrigger] = useState(marked)
  const input = useRef(null)
  const live = useRef(true)
  const working = useRef(false)
  const { stop } = dipas

  // Al cerrar se corta la petición y se suelta la foto, que solo existe aquí.
  useEffect(() => { live.current = true; return () => { live.current = false; if (working.current) stop() } }, [stop])
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])

  const set = (k) => (e) => { setError(''); setF((x) => ({ ...x, [k]: e.target.value })) }
  const draft = { ...(item ? { id: item.id } : {}), name: f.name, ...Object.fromEntries(NUMS.map((k) => [k, numOf(f[k])])), ...(from ? { est: true } : item?.est ? { est: true } : {}) }
  const sum = NUMS.every((k) => !Number.isNaN(draft[k])) && mismatch(draft)

  const submit = (e) => {
    e.preventDefault()
    const bad = itemError(draft)
    if (bad) return setError(bad)
    const r = onSave(draft)
    if (!r.ok) return setError(r.error)
    if (trigger !== marked) setMark('food', r.id, trigger, ids)
    onClose()
  }

  const ready = dipas.media.ok && dipas.ready
  const start = () => { setError(''); if (dipas.mediaOk.food) input.current?.click(); else setView('notice') }
  const accept = () => { dipas.acceptMedia('food'); setView('form'); input.current?.click() }
  const pick = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    try {
      const blob = await shrinkImage(file)
      if (!live.current) return
      setPhoto({ blob, url: URL.createObjectURL(blob) })
      setView('photo')
    } catch (err) {
      if (live.current) setError(err instanceof MediaError ? err.message : tr('No se pudo preparar el archivo.'))
    }
  }
  const drop = () => { if (working.current) stop(); setPhoto(null); setNote(''); setError(''); setView('form') }
  const estimate = async () => {
    setBusy(true); setError(''); working.current = true
    const r = await dipas.estimateFood(photo.blob, note)
    working.current = false
    if (!live.current) return
    setBusy(false)
    if (!r.ok) { if (r.error) setError(r.error); return }
    setF(fields(r.value))
    setFrom({ value: r.value, portions: '1' })
    drop()
  }
  // Las cifras de la foto por el número de porciones: el resultado queda a la vista y se puede corregir.
  const portions = (e) => {
    const n = numOf(e.target.value)
    setFrom({ ...from, portions: e.target.value })
    if (n > 0 && n <= 20) setF((x) => ({ ...x, ...Object.fromEntries(NUMS.map((k) => [k, text(from.value[k] == null ? null : Math.round(from.value[k] * n * (k === 'kcal' ? 1 : 10)) / (k === 'kcal' ? 1 : 10))])) }))
  }

  const title = item ? tr('Corregir insumo') : tr('Añadir insumo')
  const problem = error && <p role="alert" className="text-sm text-danger">{error}</p>

  // Fuera de los pasos: si se quitara con el selector de archivos abierto, la elección se perdería.
  const picker = createPortal(<input ref={input} type="file" accept={IMAGE_TYPES.join(',')} onChange={pick} className="hidden" tabIndex={-1} aria-hidden="true" />, document.body)

  if (view === 'notice') {
    return (
      <>{picker}
      <TopModal step={view} title={tr('Antes de usar una foto')} onClose={onClose}
        footer={<div className="flex flex-wrap justify-end gap-2"><button type="button" className={plainBtn} onClick={() => setView('form')}>{tr('Escribir a mano')}</button><button type="button" className={primaryBtn} onClick={accept}>{tr('Entendido, elegir foto')}</button></div>}>
        <p className="text-sm">{dipas.viaProxy ? tr('La foto y la nota que escribas van a Google por el servidor del autor de AtomDip para estimar la comida.') : tr('La foto y la nota que escribas van a Google para estimar la comida.')} {tr('En la capa gratuita, Google puede usarla para mejorar sus productos y personas pueden revisarla.')}</p>
        <p className="text-sm">{tr('Lo que comes puede decir algo de tu salud: que en la foto no salgan personas, recetas médicas ni datos tuyos.')}</p>
        <p className="text-sm muted">{tr('No se envían tu peso, tu objetivo ni lo que registraste. AtomDip no guarda la foto y le quita la ubicación y los demás metadatos.')}</p>
      </TopModal>
      </>
    )
  }
  if (view === 'photo') {
    return (
      <>{picker}
      <TopModal step={view} title={tr('Estimar con una foto')} onClose={onClose}
        footer={<div className="flex flex-wrap justify-end gap-2"><button type="button" className={plainBtn} onClick={drop}>{tr('Quitar foto')}</button><button type="button" className={primaryBtn} disabled={busy || dipas.busy} onClick={estimate}>{busy ? tr('Mirando la foto…') : tr('Estimar')}</button></div>}>
        <img src={photo.url} alt={tr('Vista previa de tu foto')} className="mx-auto max-h-56 rounded-xl object-contain" />
        <Field label={tr('Nota (opcional)')} hint={tr('Ayuda con la cantidad o lo que no se ve, p. ej. «medio plato, con aceite».')}><input className={fieldCls} maxLength={200} value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} /></Field>
        <p className="text-xs muted">{tr('Podrás corregir todo antes de registrar.')}</p>
        {problem}
      </TopModal>
      </>
    )
  }
  return (
    <>{picker}
    <TopModal step={view} title={title} onClose={onClose} onSubmit={submit} footer={<ModalFooter onClose={onClose} submitLabel={item ? tr('Guardar') : tr('Registrar')} />}>
      {from ? (
        <div className="space-y-2 rounded-xl border border-info/40 bg-info/10 p-3 text-sm" role="status">
          <p>{from.value.label ? tr('Leído de la etiqueta. Compáralo con el envase y corrige lo que haga falta.') : tr('Es una estimación por la foto: puede fallar bastante en la cantidad, el aceite y las salsas. Corrige lo que haga falta.')}</p>
          {from.value.portion && <p className="break-words text-xs">{tr('Cantidad: {portion}.', { portion: from.value.portion })}</p>}
          {from.value.doubt && <p className="text-xs text-warn">{tr('No se distinguía bien: revísalo con más cuidado.')}</p>}
        </div>
      ) : !item && (
        <div className="space-y-1.5">
          <button type="button" className={`${plainBtn} inline-flex items-center gap-2`} disabled={!ready || dipas.busy} onClick={start}><Camera size={16} aria-hidden="true" />{tr('Usar una foto')}</button>
          <p className="text-xs muted">{ready ? tr('De la comida o de su etiqueta. También puedes escribirlo todo a mano.') : tr('Estimar con una foto necesita Gemini en Ajustes de Dipas: los demás motores no ven imágenes. Mientras tanto, escribe los datos a mano.')}</p>
        </div>
      )}
      <Field label={tr('Qué comiste')}><input className={fieldCls} autoFocus={!!item || !ready} maxLength={MAX_NAME} value={f.name} onChange={set('name')} placeholder={tr('Ej. Arroz con pollo')} /></Field>
      {from && <Field label={tr('Porciones')}><input className={`${fieldCls} tabular-nums`} inputMode="decimal" maxLength={4} value={from.portions} onChange={portions} /></Field>}
      <div className="grid grid-cols-2 gap-3">
        {[['kcal', tr('Calorías (kcal)')], ['protein', tr('Proteínas (g)')], ['carbs', tr('Carbohidratos (g)')], ['fat', tr('Grasas (g)')]].map(([k, label]) => (
          <Field key={k} label={label}><input className={`${fieldCls} tabular-nums`} inputMode="decimal" autoComplete="off" maxLength={6} value={f[k]} onChange={set(k)} /></Field>
        ))}
      </div>
      {sum > 0 && <p className="text-xs text-warn">{tr('Esos gramos suman unas {kcal}: revisa si las cifras son de la misma porción. Puedes registrarlo igual.', { kcal: kcal(sum) })}</p>}
      <p className="text-xs muted">{tr('Los gramos son opcionales: vacíos cuentan como 0.')}</p>
      <AwarenessPicker food value={trigger} onChange={setTrigger} />
      {problem}
    </TopModal>
    </>
  )
}

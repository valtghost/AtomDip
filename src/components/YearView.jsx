import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { Field, fieldCls } from './finance/Modal.jsx'
import FilePicker from './FilePicker.jsx'
import Select from './Select.jsx'
import { dangerBtn, linkBtn, plainBtn, primaryBtn } from './cloud/status.js'
import { archivedIn, confirms, confirmText } from '../lib/purge.js'
import { dueYear, purgeFrom, summaryFrom } from '../lib/years.js'
import { blockLabel } from '../lib/financeStats.js'
import { formatMoney } from '../lib/finance.js'
import { monthName } from '../lib/stats.js'
import { downloadFile, downloadJson } from '../lib/useStore.js'
import { isFail } from '../lib/goals.js'
import { fromKey, toKey } from '../lib/dates.js'
import { useToday } from '../lib/useToday.js'
import { tr, locale } from '../lib/i18n.js'

const MAX_FILE = 20_000_000
const day = (k) => fromKey(k).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' })
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

async function readFile(file) {
  if (file.size > MAX_FILE) throw new Error(tr('Ese archivo es demasiado grande para ser de AtomDip.'))
  return file.text()
}

const Stat = ({ label, value }) => (
  <div className="min-w-0">
    <dt className="text-xs muted">{label}</dt>
    <dd className="break-words text-lg font-semibold tabular-nums">{value}</dd>
  </div>
)

function Lines({ title, rows }) {
  if (!rows.length) return null
  return (
    <div>
      <h3 className="text-sm font-medium">{title}</h3>
      <ul className="mt-1 space-y-0.5 text-sm">
        {rows.map(([a, b], i) => <li key={i} className="flex justify-between gap-3"><span className="min-w-0 break-words">{a}</span><span className="shrink-0 text-right tabular-nums muted">{b}</span></li>)}
      </ul>
    </div>
  )
}

const GOAL_STATE = { get met() { return tr('A tiempo') }, get late() { return tr('Tarde') }, get overdue() { return tr('Vencida') }, get dropped() { return tr('Abandonada') } }

function Verdict({ v, year }) {
  return (
    <section className="card space-y-3 px-4 py-4">
      <h2 className="section-title">{v.title}</h2>
      {v.score != null && <p className="text-sm muted"><span className="text-3xl font-semibold tabular-nums text-accent">{v.score}%</span>{' '}{tr('cerca de la persona que quieres ser')}</p>}
      <p className="text-sm">{v.text}</p>
      <h3 className="text-sm font-medium">{tr('Para {year}', { year: year + 1 })}</h3>
      <ul className="list-disc space-y-1 pl-5 text-sm">{v.tips.map((t) => <li key={t}>{t}</li>)}</ul>
    </section>
  )
}

function Summary({ s }) {
  const { habits: h, finance: f, goals: g } = s
  const money = (c) => formatMoney(c, f.currency)
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <section className="card space-y-4 px-4 py-4">
        <h2 className="section-title">{tr('Hábitos')}</h2>
        <dl className="grid grid-cols-2 gap-3">
          <Stat label={tr('Cumplidos')} value={tr('{done} de {total}', { done: h.done, total: h.total })} />
          <Stat label={tr('Promedio anual')} value={h.avg == null ? '—' : `${h.avg}%`} />
          <Stat label={tr('Racha máxima del año')} value={`${h.best} d`} />
          <Stat label={tr('Eventos de un día')} value={tr('{done} de {total}', { done: h.events.done, total: h.events.total })} />
        </dl>
        <Lines title={tr('Por mes')} rows={h.months.map((m) => [cap(monthName(m.month)), m.live ? tr('{pct}% (sin cerrar)', { pct: m.pct }) : `${m.pct}%`])} />
        <Lines title={tr('Por hábito')} rows={h.items.map((i) => [i.name, tr('{done} de {total}', { done: i.done, total: i.total })])} />
        <Lines title={tr('Dejar y moderar (veces anotadas)')} rows={h.quits.map((q) => [q.name, q.used])} />
      </section>
      <section className="card space-y-4 px-4 py-4">
        <h2 className="section-title">{tr('Finanzas')}</h2>
        <dl className="grid grid-cols-2 gap-3">
          <Stat label={tr('Ingresos')} value={money(f.income)} />
          <Stat label={tr('Gastos')} value={money(f.spent)} />
          <Stat label={tr('Balance')} value={money(f.net)} />
          <Stat label={tr('Promedio anual')} value={f.avg == null ? '—' : `${f.avg}%`} />
        </dl>
        <Lines title={tr('Por bloque')} rows={Object.entries(f.blocks).filter(([, v]) => v).map(([id, v]) => [blockLabel(id), money(v)])} />
        {f.debt && <Lines title={tr('Deudas (ya incluido en los bloques)')} rows={[[tr('Abonado'), money(f.debt.paid)], ...(f.debt.wants ? [[tr('De eso, en Gustos'), money(f.debt.wants)]] : [])]} />}
        <Lines title={tr('Por mes (ingresos / gastos)')} rows={f.months.map((m) => [cap(monthName(m.month)), `${money(m.income)} / ${money(m.spent)}`])} />
        <Lines title={tr('Etiquetas que más pesan')} rows={f.tags.map((t) => [t.tag, money(t.amount)])} />
        {f.currencies.length > 1 && <Lines title={tr('Saldo por moneda')} rows={f.currencies.map((c) => [c.currency, formatMoney(c.net, c.currency)])} />}
      </section>
      <section className="card space-y-3 px-4 py-4 lg:col-span-2">
        <h2 className="section-title">{tr('Metas')}</h2>
        <dl className="grid grid-cols-3 gap-3">
          <Stat label={tr('A tiempo')} value={g.met} />
          <Stat label={tr('Falladas')} value={g.failed} />
          <Stat label={tr('Puntos')} value={g.points} />
        </dl>
        <Lines title={tr('Detalle')} rows={[...g.rows].sort((a, b) => isFail(a.state) - isFail(b.state)).map((r) => [r.title, GOAL_STATE[r.state]])} />
      </section>
    </div>
  )
}

// Borrar es para siempre: nada viene relleno ni se hace solo. Las comprobaciones de verdad están en purge.js.
function Purge({ year, status, actions, signedIn, onDone }) {
  const [asked, setAsked] = useState(false)
  const [file, setFile] = useState(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const phrase = confirmText(year)
  const c = status.counts
  const submit = async (e) => {
    e.preventDefault()
    if (!file) return setError(tr('Elige desde tu disco el archivo anual que descargaste.'))
    setBusy(true)
    setError('')
    let r
    try { r = await actions.purge(year, { file: await readFile(file), confirm: typed }) } catch (err) { r = { ok: false, error: err.message } }
    setBusy(false)
    if (!r.ok) return setError(r.error)
    onDone(tr('El detalle de {year} se borró. El resumen queda aquí.', { year }))
  }
  if (!asked) return <button type="button" className={plainBtn} onClick={() => setAsked(true)}>{tr('Borrar el detalle de {year}…', { year })}</button>
  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <div className="space-y-1 text-sm">
        <p className="font-medium text-danger">{tr('Se borra para siempre de la app:')}</p>
        <p className="muted">{tr('Hasta el {habits} en Hábitos: {marks} marcas, {slips} recaídas u ocurrencias, {events} eventos de un día y {versions} versiones antiguas de hábitos. Hasta el {finance} en Finanzas: {movements} movimientos.', { habits: day(status.cut.habits), marks: c.marks, slips: c.slips, events: c.events, versions: c.versions, finance: day(status.cut.finance), movements: c.movements })}</p>
        <p className="font-medium">{tr('Se conserva:')}</p>
        <p className="muted">{tr('Hábitos, gastos e ingresos fijos, suscripciones, etiquetas, cierres mensuales, resúmenes, rachas, metas, notas, diario, alimentación y la conversación de Dipas. Las copias de seguridad de este navegador (Ajustes) pueden seguir teniendo el detalle.')}</p>
        <p className="text-warn">{signedIn ? tr('Cierra las otras pestañas de AtomDip antes de seguir. Con tu cuenta, hace falta estar sincronizado.') : tr('Cierra las otras pestañas de AtomDip antes de seguir.')}</p>
      </div>
      <FilePicker label={tr('1. Elige desde tu disco el archivo atomdip-anual-{year}.json', { year })} file={file} accept="application/json,.json" onPick={(f) => { setFile(f); setError('') }} />
      <Field label={tr('2. Escribe {phrase}', { phrase })}>
        <input className={fieldCls} value={typed} autoComplete="off" onChange={(e) => { setTyped(e.target.value); setError('') }} />
      </Field>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={dangerBtn} disabled={busy || !file || !confirms(year, typed)}>{busy ? tr('Comprobando…') : tr('Borrar el detalle de {year}', { year })}</button>
        <button type="button" className={plainBtn} disabled={busy} onClick={() => { setAsked(false); setFile(null); setTyped(''); setError('') }}>{tr('Cancelar')}</button>
      </div>
    </form>
  )
}

function Restore({ actions, onDone }) {
  const [file, setFile] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    if (!file) return setError(tr('Elige el archivo del último año borrado.'))
    setBusy(true)
    let r
    try { r = await actions.restore(await readFile(file)) } catch (err) { r = { ok: false, error: err.message } }
    setBusy(false)
    if (!r.ok) return setError(r.error)
    setFile(null)
    setError('')
    e.target.reset()
    onDone(tr('Se recuperó el detalle del archivo.'))
  }
  return (
    <form onSubmit={submit} noValidate className="card space-y-3 px-4 py-4">
      <h2 className="section-title">{tr('Recuperar lo borrado')}</h2>
      <p className="text-xs muted">{tr('Devuelve el detalle del último año borrado, con el mismo archivo que usaste.')}</p>
      <FilePicker label={tr('Archivo anual')} file={file} accept="application/json,.json" onPick={(f) => { setFile(f); setError('') }} />
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      <button type="submit" className={plainBtn} disabled={busy}>{busy ? tr('Recuperando…') : tr('Recuperar')}</button>
    </form>
  )
}

// Los meses que faltan se cierran aquí mismo: Estadísticas solo ofrece los de los últimos 12, y borrar los exige todos.
function OpenMonths({ title, months, onClose, onError }) {
  if (!months.length) return null
  return (
    <div>
      <p className="font-medium">{title}</p>
      <ul>
        {months.map((m) => (
          <li key={m} className="flex items-center justify-between gap-3">
            <span className="muted">{cap(monthName(m))}</span>
            <button type="button" className={`${linkBtn} min-h-9`} aria-label={tr('Cerrar {m} en {title}', { m: monthName(m), title })} onClick={() => { const r = onClose(m); onError(r.ok ? '' : r.error) }}>{tr('Cerrar mes')}</button>
          </li>
        ))}
      </ul>
    </div>
  )
}

// actions: cloud.year. api: useYears. purged: { habits, finance } (marcas de borrado). years: resúmenes guardados.
export default function YearView({ actions, api, purged, years, stats, signedIn, hasBackups, onOpenSettings, onClose, onCloseFinance, initialYear }) {
  const [closeError, setCloseError] = useState('')
  const today = toKey(useToday())
  const current = Number(today.slice(0, 4))
  const [picked, setPicked] = useState(initialYear || null)
  const year = picked || dueYear(today)
  const options = [...new Set([current, dueYear(today), ...Object.keys(years.summaries).map(Number)])].sort((a, b) => b - a)
  const [data, setData] = useState(null) // { view } | { error }
  const [version, setVersion] = useState(0)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    try { setData({ view: actions.view(year) }) } catch { setData({ error: tr('No se pueden leer los datos de este navegador.') }) }
  }, [actions, year, today, years, stats, purged.habits, purged.finance, version])
  useEffect(() => {
    const reload = () => setVersion((v) => v + 1)
    window.addEventListener('atomdip:reload', reload)
    return () => window.removeEventListener('atomdip:reload', reload)
  }, [])
  const done = (text) => { setMsg(text); setVersion((v) => v + 1) }
  const [downloadError, setDownloadError] = useState('')
  const download = () => {
    try {
      const f = actions.file(year)
      downloadJson(f.name, f.text)
      api.seen(year, 'saved')
      setDownloadError('')
    } catch {
      setDownloadError(tr('No se pudo preparar el archivo.'))
    }
  }

  const print = () => {
    try { const f = actions.report(year); downloadFile(f.name, f.text, f.type); api.seen(year, 'saved'); setDownloadError('') } catch { setDownloadError(tr('No se pudo preparar el archivo.')) }
  }

  const v = data?.view?.year === year ? data.view : null
  const archived = archivedIn({ habits: { purged: purged.habits }, finance: { purged: purged.finance } }, year)
  const status = v?.status
  const open = status ? status.missing.habits.length + status.missing.finance.length : 0
  return (
    <div className="space-y-4">
      <div className="max-w-40">
        <Field label={tr('Año')}>
          <Select value={year} onChange={(y) => { setPicked(y); setMsg(''); setDownloadError('') }} options={options.map((y) => [y, String(y)])} />
        </Field>
      </div>
      {msg && <p className="text-sm text-ok" role="status">{msg}</p>}
      {data?.error && <p className="text-sm text-danger" role="alert">{data.error}</p>}
      {v && (
        <>
          {archived && <p className="rounded-lg bg-slate-100 px-3 py-2.5 text-xs muted dark:bg-ink-800">{years.summaries[year] ? tr('El detalle de {year} se borró: este es el resumen que quedó.', { year }) : tr('Parte de {year} se borró: las cifras solo incluyen lo que queda.', { year })}</p>}
          {!archived && year <= api.archive.year && (v.summary.habits.total > 0 || v.summary.finance.months.length > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-100 px-3 py-2.5 text-xs dark:bg-ink-800">
              <span className="muted">{api.archive.isOpen(year) ? tr('Reabriste {year}: su detalle se ve en Calendario y Finanzas.', { year }) : tr('El detalle de {year} está archivado: no se muestra, pero no se borró nada.', { year })}</span>
              <button type="button" className={`${linkBtn} min-h-9`} onClick={() => { const r = api.setOpen(year, !api.archive.isOpen(year)); if (!r.ok) setDownloadError(r.error) }}>{api.archive.isOpen(year) ? tr('Archivar otra vez') : tr('Reabrir {year}', { year })}</button>
            </div>
          )}
          {v.verdict && v.downloadable && <Verdict v={v.verdict} year={year} />}
          <Summary s={v.summary} />

          <section className="card space-y-3 px-4 py-4">
            <h2 className="section-title">{tr('Guardar el año')}</h2>
            {v.downloadable ? (
              <>
                <p className="text-xs muted">{tr('Un respaldo completo que también se puede importar. Incluye tus notas, tu diario y tu alimentación sin cifrar: guárdalo en un lugar privado.')}</p>
                <button type="button" className={`${primaryBtn} inline-flex items-center gap-1.5`} onClick={download}><Download size={16} aria-hidden="true" />{tr('Descargar {year}', { year })}</button>
                <p className="text-xs muted">{tr('O solo el resumen, para imprimir o guardar como PDF. Sin notas ni diario.')}</p>
                <button type="button" className={plainBtn} onClick={print}>{tr('Descargar resumen')}</button>
                {downloadError && <p className="text-sm text-danger" role="alert">{downloadError}</p>}
              </>
            ) : <p className="text-sm muted">{tr('El año sigue en curso. Podrás descargarlo desde el {year}.', { year: day(summaryFrom(year)) })}</p>}

            {v.downloadable && !status.empty && (
              <div className="space-y-3 border-t border-slate-200 pt-3 dark:border-ink-700">
                <h3 className="text-sm font-medium">{tr('Borrar el detalle (opcional)')}</h3>
                <p className="text-xs muted">{tr('Elimina el historial día a día y deja el resumen, para liberar espacio. Nunca se hace solo.')}</p>
                {!status.open && <p className="text-sm muted">{tr('Se puede desde el {year}.', { year: day(purgeFrom(year)) })}</p>}
                {open > 0 && (
                  <div className="space-y-2 text-sm">
                    <p className="text-warn">{tr('Antes hay que cerrar estos meses. Cada cierre guarda la nota tal como está.')}</p>
                    <OpenMonths title={tr('Hábitos')} months={status.missing.habits} onClose={onClose} onError={setCloseError} />
                    <OpenMonths title={tr('Finanzas')} months={status.missing.finance} onClose={onCloseFinance} onError={setCloseError} />
                    {closeError && <p className="text-danger" role="alert">{closeError}</p>}
                  </div>
                )}
                {status.ok && <Purge key={year} year={year} status={status} actions={actions} signedIn={signedIn} onDone={done} />}
              </div>
            )}
            {v.downloadable && status.empty && <p className="text-xs muted">{tr('No queda detalle de {year} que borrar.', { year })}</p>}
          </section>
        </>
      )}
      {(purged.habits || purged.finance) && <Restore actions={actions} onDone={done} />}
      {hasBackups && <button type="button" className={`${linkBtn} min-h-9`} onClick={onOpenSettings}>{tr('Ver las copias de seguridad de este navegador')}</button>}
    </div>
  )
}

import { useState } from 'react'
import { Plus, RefreshCw } from 'lucide-react'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { Bar } from './BudgetSummary.jsx'
import { Segmented, Switch } from './Modal.jsx'
import Select from '../Select.jsx'
import { CloseModal, InvestmentModal, PriceModal, currencyCodes } from './InvestmentModals.jsx'
import { DebtVsReturn } from './Debts.jsx'
import { debtsOfInvestment } from '../../lib/debts.js'
import Outcome from './Outcome.jsx'
import { rowAction } from '../Menu.jsx'
import { usePrices } from '../../lib/usePrices.js'
import { ASSET_TYPES, METALS, exchange, portfolio, position, rateNow, recoveryText, resultText, scaledText, unitCostText, verdictText } from '../../lib/investments.js'
import { FAIL_TEXT, PRICE_NOTICE, sourceOf, statusText } from '../../lib/prices.js'
import { formatMoney } from '../../lib/finance.js'
import { rateText } from '../../lib/fx.js'
import { fmtShort, fromKey } from '../../lib/dates.js'

const day = (k) => `${fmtShort(fromKey(k))} ${k.slice(0, 4)}`
const typeName = (i) => (i.assetType === 'gold' ? METALS.find(([k]) => k === i.symbol)?.[1] : ASSET_TYPES.find(([k]) => k === i.assetType)[1])
const NEEDS = { price: 'Falta un precio para calcular su valor actual.', quantity: 'Falta la cantidad para calcular su valor actual (o escribe el valor total a mano).' }
const RATE_SOURCE = { reference: 'tu tipo de referencia', last: 'el último que usaste' }
const rateNote = (finance, currency) => {
  const r = rateNow(finance, currency)
  return r && r.source !== 'base' ? `1 ${currency} = ${rateText(r.rate)} ${finance.currency} (${RATE_SOURCE[r.source]}${r.date ? `, ${day(r.date)}` : ''})` : ''
}
// Precio × 1e8 -> texto. Por debajo de 1 se muestran todas sus cifras.
const priceText = (price, currency) => (price < 100_000_000 ? `${scaledText(price)} ${currency}` : formatMoney(Math.round(price / 1_000_000), currency))

// Subvista de Finanzas. usePrices vive solo aquí: nada se consulta fuera de esta vista.
export default function Investments({ invest, debts, finance, today, onReturn, onRates, onCurrency, needsCurrency }) {
  const items = invest.investments.items
  const prices = usePrices(items)
  const [view, setView] = useState('list') // 'list' | 'stats'
  const [modal, setModal] = useState(null) // { type: 'edit' | 'price' | 'close', id? }
  const [error, setError] = useState('')
  const item = modal?.id ? items.find((x) => x.id === modal.id) : undefined
  const totals = portfolio(invest.investments, finance, { quoteOf: prices.quoteOf, today })
  const money = (c) => formatMoney(c, finance.currency)
  const sorted = [...items].sort((a, b) => (a.buyDate < b.buyDate ? 1 : -1))
  const groups = [['Activas', sorted.filter((i) => i.status === 'active')], ['Terminadas', sorted.filter((i) => i.status === 'closed')]].filter(([, l]) => l.length)
  const add = () => (needsCurrency ? onCurrency() : setModal({ type: 'edit' }))
  const run = (r) => setError(r.ok ? '' : r.error)
  const displays = new Set(items.map((i) => i.displayCurrency))
  const common = displays.size === 1 ? [...displays][0] : ''

  return (
    <div className="space-y-5">
      {!items.length ? (
        <div className="empty">
          <p>Anota lo que invertiste en cripto, oro, acciones, mercadería para revender o un proyecto propio. Cada retorno que registres como ingreso extra muestra cuánto falta para recuperarlo, y al terminarla ves si hubo ganancia o pérdida.</p>
          <button type="button" onClick={add} className="mt-4 inline-flex items-center gap-1.5 rounded-lg btn-primary px-3 py-2 text-sm font-medium"><Plus size={16} />Añadir inversión</button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented label="Vista de inversiones" className="w-full sm:w-80" options={[['list', 'Cartera'], ['stats', 'Estadísticas']]} value={view} onChange={setView} />
            <button type="button" onClick={add} className="flex items-center gap-1.5 rounded-lg btn-primary px-3 py-2 text-sm font-medium"><Plus size={16} strokeWidth={2.5} />Añadir</button>
          </div>

          <Totals totals={totals} money={money} currency={finance.currency} />

          {view === 'list' && (
            <>
              <Prices prices={prices} />
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="muted">Ver todas en</span>
                <Select label="Ver todas en" className={common ? 'w-24' : 'w-52'} value={common} onChange={(c) => c && run(invest.display(null, c))} options={[...(common ? [] : [['', 'Cada una en la suya']]), ...currencyCodes(finance.currency, common).map((c) => [c, c])]} />
              </div>
            </>
          )}
          {error && <p className="text-sm text-danger" role="alert">{error}</p>}

          {groups.map(([title, list]) => (
            <div key={title} className="space-y-3">
              <h2 className="section-title">{view === 'stats' ? `Estadísticas · ${title.toLowerCase()}` : title}</h2>
              <ul className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0">
                {list.map((inv) => {
                  const p = position(inv, finance, { quote: prices.quoteOf(inv), today })
                  // Financiada con una deuda buena sin terminar: lo que importa es cuánto falta para pagarla, no para recuperar el costo.
                  const owed = inv.status === 'active' ? debtsOfInvestment(inv.id, debts, finance, today) : []
                  const debt = owed.length > 0 && owed.map((x) => <DebtVsReturn key={x.debt.id} d={x.debt} s={x.status} finance={finance} investments={items} titled />)
                  return view === 'stats'
                    ? <StatsCard key={inv.id} inv={inv} p={p} debt={debt} />
                    : <Card key={inv.id} inv={inv} p={p} debt={debt} finance={finance} prices={prices} invest={invest} run={run} onRates={onRates} onReturn={onReturn} open={(type) => setModal({ type, id: inv.id })} />
                })}
              </ul>
            </div>
          ))}
          <p className="text-xs muted">Describe lo que pasó con las cifras que registraste. No es asesoría financiera ni un pronóstico.</p>
        </>
      )}

      {modal?.type === 'edit' && <InvestmentModal item={item} finance={finance} today={today} api={invest} onClose={() => setModal(null)} onNeedCurrency={() => { setModal(null); onCurrency() }} />}
      {modal?.type === 'price' && item && <PriceModal item={item} finance={finance} api={invest} onClose={() => setModal(null)} />}
      {modal?.type === 'close' && item && <CloseModal item={item} finance={finance} today={today} api={invest} onClose={() => setModal(null)} />}
    </div>
  )
}

function Figure({ label, value, note }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs muted">{label}</dt>
      <dd className="mt-0.5 break-words font-medium tabular-nums">{value}</dd>
      {note && <dd className="text-[11px] muted lg:text-[.6875rem]">{note}</dd>}
    </div>
  )
}

// Consolidado en la moneda principal. Sin precio de alguna, el resultado no se llama pérdida.
function Totals({ totals: { active: a, closed: c, skipped }, money, currency }) {
  const signed = (v) => `${v > 0 ? '+' : ''}${money(v)}`
  return (
    <div className="card space-y-3 px-5 py-4 text-sm">
      {a.count > 0 && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Figure label={`Invertido (${a.count} activa${a.count === 1 ? '' : 's'})`} value={money(a.cost)} />
          <Figure label="Devuelto" value={money(a.returned)} />
          <Figure label="Valor actual" value={a.count === a.unpriced ? 'Sin precio' : money(a.value)} note={a.unpriced && a.count !== a.unpriced ? `sin ${a.unpriced} sin precio` : ''} />
          {a.unpriced
            ? <Figure label="Por recuperar" value={money(Math.max(0, a.cost - a.returned))} note="sin valor actual de todas" />
            : <Figure label="Resultado estimado" value={signed(a.pnl)} />}
        </dl>
      )}
      {c.count > 0 && (
        <p className="tabular-nums">
          <span className="muted">Terminadas ({c.count}): </span><span className="font-medium">{resultText(c.pnl, currency)}</span>
          <span className="block text-xs muted">{c.profit} con ganancia · {c.loss} con pérdida · {c.even} en tablas</span>
        </p>
      )}
      {skipped > 0 && <p className="text-xs text-warn">{skipped} registrada{skipped === 1 ? '' : 's'} con otra moneda principal no se suma{skipped === 1 ? '' : 'n'}.</p>}
    </div>
  )
}

function Prices({ prices }) {
  if (prices.on === null) {
    return (
      <div role="group" aria-label="Precios en línea" className="card space-y-3 px-4 py-3 text-sm">
        <p>{PRICE_NOTICE}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded-lg btn-primary px-3 py-2 text-sm font-medium" onClick={() => prices.setOn(true)}>Activar precios en línea</button>
          <button type="button" className="rounded-lg px-3 py-2 text-sm muted hover:bg-slate-100 dark:hover:bg-ink-700" onClick={() => prices.setOn(false)}>Seguir a mano</button>
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <Switch checked={prices.on} onChange={prices.setOn} label="Precios en línea" />
      <span>Precios en línea {prices.on ? 'activados' : 'apagados'}</span>
      {prices.on && (
        <button type="button" className={`${rowAction} ml-auto`} onClick={prices.refresh} disabled={prices.busy} title="Como mucho una vez por minuto">
          <RefreshCw size={14} className={prices.busy ? 'animate-spin' : ''} aria-hidden="true" />{prices.busy ? 'Consultando…' : 'Actualizar'}
        </button>
      )}
    </div>
  )
}

function Card({ inv, p, debt, finance, prices, invest, run, onRates, onReturn, open }) {
  const closed = inv.status === 'closed'
  const [reopening, setReopening] = useState(false)
  const quote = prices.quoteOf(inv)
  // Todo se calcula en la principal; la moneda de consulta solo cambia lo que se ve.
  const wanted = inv.displayCurrency
  const can = wanted === p.currency || exchange(p.cost, p.currency, wanted, finance) != null
  const shown = can ? wanted : p.currency
  const conv = (c) => (shown === p.currency ? c : exchange(c, p.currency, shown, finance))
  const money = (c) => formatMoney(conv(c), shown)
  const view = { ...p, currency: shown, missing: conv(p.missing), profit: conv(p.profit), pnl: conv(p.pnl) }
  const value = p.value == null ? null : formatMoney(shown === quote.currency ? p.native : conv(p.value), shown)
  const failed = prices.failed[`${inv.assetType}:${inv.symbol}`]
  const per = quote?.per === 'total' ? 'valor total' : inv.assetType === 'gold' ? 'por onza' : 'por unidad'
  const each = unitCostText(conv(p.cost), inv.quantity, shown, inv)
  const notes = [shown !== p.currency && rateNote(finance, shown), p.value != null && quote.currency !== shown && rateNote(finance, quote.currency)].filter(Boolean)
  const link = (label, onClick) => <button type="button" className="text-accent hover:underline" onClick={onClick}>{label}</button>

  return (
    <li className="card space-y-3 px-4 py-4 text-sm">
      <div>
        <h3 className="break-words font-medium">{inv.name}</h3>
        <p className="text-xs muted">{[typeName(inv), inv.assetType !== 'gold' && inv.symbol, inv.quantity && `${scaledText(inv.quantity)}${inv.unit ? ` ${inv.unit}` : ''}`, `compra ${day(inv.buyDate)}`, closed && `terminada ${day(inv.closedAt)}`].filter(Boolean).join(' · ')}</p>
      </div>

      {closed ? (
        <>
          <Outcome result={conv(p.pnl)} text={resultText(conv(p.pnl), shown)} />
          {p.drift && <p className="text-xs text-warn" role="status">Sus movimientos ya no coinciden con las cifras del cierre. Reábrela y vuelve a terminarla.</p>}
        </>
      ) : debt || (
        <div className="space-y-1.5">
          <Bar value={p.progress} max={100} color="rgb(var(--ok))" label={`${inv.name}: ${p.progress} % del costo recuperado`} />
          <p className="font-medium">{recoveryText(view)}</p>
          <p className="text-xs muted">{verdictText(view)}</p>
        </div>
      )}

      <dl className="grid grid-cols-2 gap-3">
        <Figure label="Costo" value={money(p.cost)} note={inv.buyCurrency !== shown ? `pagado: ${formatMoney(inv.costBasis, inv.buyCurrency)}` : ''} />
        {each && <Figure label="Costo unitario" value={each} />}
        <Figure label="Capital recuperado" value={money(p.returned)} note={closed ? 'incluye la venta' : `${p.progress} %`} />
        {!closed && <Figure label="Valor actual" value={value ?? (p.mismatch ? 'No se suma' : 'Sin valor')} />}
        {!closed && !p.partial && <Figure label="Resultado total estimado" value={`${view.pnl > 0 ? '+' : ''}${formatMoney(view.pnl, shown)}`} />}
      </dl>

      {!closed && (
        <div className="space-y-1 text-xs">
          <p className="muted">
            {quote && <span className="font-medium tabular-nums">{priceText(quote.price, quote.currency)} {per} · </span>}
            {statusText(quote)}
          </p>
          {!p.mismatch && NEEDS[p.needs] && <p className="text-warn">{NEEDS[p.needs]}</p>}
          {!p.mismatch && p.needs && !NEEDS[p.needs] && <p className="text-warn">Falta el tipo de cambio de {p.needs}. {link('Añadir en Tipos de cambio', onRates)}</p>}
          {failed && prices.on && <p className="text-warn" role="status">{FAIL_TEXT[failed]}</p>}
          {inv.assetType === 'equity' && inv.symbol && !sourceOf(inv) && <p className="muted">No hay fuente en línea para acciones: escribe el precio.</p>}
        </div>
      )}
      {!can && <p className="text-xs text-warn">Se muestra en {p.currency}: falta el tipo de cambio de {wanted}. {link('Añadir en Tipos de cambio', onRates)}</p>}
      {notes.map((n) => <p key={n} className="text-xs muted tabular-nums">Convertido con {n}</p>)}

      <div className="flex items-center gap-2 text-xs">
        <span className="muted">Moneda de consulta</span>
        <Select label={`Moneda de consulta de ${inv.name}`} className="w-24" value={wanted} onChange={(c) => run(invest.display(inv.id, c))} options={currencyCodes(finance.currency, wanted).map((c) => [c, c])} />
      </div>

      <div className="flex flex-wrap items-center gap-1 border-t border-slate-200 pt-2 dark:border-ink-700">
        {!closed && <button type="button" className={rowAction} onClick={() => onReturn(inv)}>Registrar retorno</button>}
        {!closed && <button type="button" className={rowAction} onClick={() => open('price')}>Precio a mano</button>}
        {!closed && <button type="button" className={rowAction} onClick={() => open('close')}>Terminar inversión</button>}
        {closed && !reopening && <button type="button" className={rowAction} onClick={() => setReopening(true)}>Reabrir</button>}
        <button type="button" className={rowAction} onClick={() => open('edit')}>Editar</button>
        <HoldToDeleteButton exitTarget={null} className="icon-btn ml-auto h-9 w-9 hover:!text-danger" onConfirm={() => run(invest.remove(inv.id))} label={`Eliminar ${inv.name}`}
          hint="Mantén pulsado para eliminar (sus ingresos se quedan)" confirmText={`¿Eliminar «${inv.name}»?\nSus ingresos se quedan en Finanzas como ingresos normales.`} />
      </div>
      {closed && reopening && (
        <div role="group" aria-label="Reabrir inversión" className="flex flex-wrap items-center gap-2 text-xs">
          <span className="min-w-0 flex-1">¿Reabrirla?{inv.finalSettlement.recorded ? ' Se quita el ingreso de la venta.' : ''}</span>
          <button type="button" className={rowAction} onClick={() => setReopening(false)}>Cancelar</button>
          <button type="button" className="rounded-lg border border-accent/50 px-2.5 py-1.5 text-xs font-medium hover:bg-accent/10" onClick={() => { setReopening(false); run(invest.reopen(inv.id)) }}>Sí, reabrir</button>
        </div>
      )}
    </li>
  )
}

// Cifras en la moneda principal, desde la fecha de compra.
function StatsCard({ inv, p, debt }) {
  const money = (c) => formatMoney(c, p.currency)
  const closed = inv.status === 'closed'
  const pct = (v) => `${v > 0 ? '+' : ''}${String(v).replace('.', ',')} %`
  return (
    <li className="card space-y-3 px-4 py-4 text-sm">
      <div>
        <h3 className="break-words font-medium">{inv.name}</h3>
        <p className="text-xs muted">Desde {day(inv.buyDate)} · {p.days} día{p.days === 1 ? '' : 's'}</p>
      </div>
      {closed ? <Outcome result={p.pnl} text={resultText(p.pnl, p.currency)} /> : debt || <p className="font-medium">{verdictText(p)}</p>}
      <dl className="grid grid-cols-2 gap-3">
        <Figure label="Costo" value={money(p.cost)} />
        <Figure label="Devuelto" value={money(p.returned)} />
        {!closed && <Figure label="Valor actual" value={p.value == null ? 'Sin valor' : money(p.value)} />}
        {p.partial
          ? !debt && <Figure label="Por recuperar" value={money(p.missing)} note="sin valor actual" />
          : <Figure label={closed ? 'Resultado final' : 'Resultado estimado'} value={`${p.pnl > 0 ? '+' : ''}${money(p.pnl)}`} />}
        {!p.partial && <Figure label="Rendimiento sobre el costo" value={pct(p.roi)} note="acumulado, no una promesa" />}
        {p.yearly != null && <Figure label="Promedio simple por año" value={pct(p.yearly)} note="de lo ya ocurrido" />}
      </dl>
    </li>
  )
}

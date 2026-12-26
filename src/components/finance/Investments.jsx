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
import { PriceConsent, StockKey } from './PriceSetup.jsx'
import { dayText as day, priceText, unitName } from './priceText.js'
import { usePrices } from '../../lib/usePrices.js'
import { ASSET_TYPES, METALS, exchange, portfolio, position, rateGap, rateNow, recoveryText, resultText, scaledText, unitCostText, verdictText } from '../../lib/investments.js'
import { FAIL_TEXT, PRICES_URL, quoteKey, statusText } from '../../lib/prices.js'
import { formatMoney } from '../../lib/finance.js'
import { rateText } from '../../lib/fx.js'
import { tr, trn, fmtDec, pct } from '../../lib/i18n.js'
import { trx } from '../trx.js'

const typeName = (i) => (i.assetType === 'gold' ? METALS.find(([k]) => k === i.symbol)?.[1] : ASSET_TYPES.find(([k]) => k === i.assetType)[1])
const NEEDS = { get price() { return tr('Falta un precio para calcular su valor actual.') }, get quantity() { return tr('Falta la cantidad para calcular su valor actual (o escribe el valor total a mano).') } }
const RATE_SOURCE = { get reference() { return tr('tu tipo de cambio') }, get auto() { return tr('automático, Frankfurter') }, get last() { return tr('el último que usaste') } }
const rateNote = (finance, currency) => {
  const r = rateNow(finance, currency)
  return r && r.source !== 'base' ? `1 ${currency} = ${rateText(r.rate)} ${finance.currency} (${RATE_SOURCE[r.source]}${r.date ? `, ${day(r.date)}` : ''})` : ''
}

// Subvista de Finanzas. usePrices vive solo aquí: nada se consulta fuera de esta vista.
export default function Investments({ invest, debts, finance: saved, today, onReturn, onRates, onCurrency, needsCurrency }) {
  const items = invest.investments.items
  const prices = usePrices(items, saved)
  const finance = prices.finance // con los tipos automáticos: solo para calcular
  const [view, setView] = useState('list') // 'list' | 'stats'
  const [modal, setModal] = useState(null) // { type: 'edit' | 'price' | 'close', id? }
  const [error, setError] = useState('')
  const item = modal?.id ? items.find((x) => x.id === modal.id) : undefined
  const totals = portfolio(invest.investments, finance, { quoteOf: prices.quoteOf, today })
  const money = (c) => formatMoney(c, finance.currency)
  const sorted = [...items].sort((a, b) => (a.buyDate < b.buyDate ? 1 : -1))
  const groups = [[tr('Activas'), sorted.filter((i) => i.status === 'active')], [tr('Terminadas'), sorted.filter((i) => i.status === 'closed')]].filter(([, l]) => l.length)
  const add = () => (needsCurrency ? onCurrency() : setModal({ type: 'edit' }))
  const run = (r) => setError(r.ok ? '' : r.error)
  const displays = new Set(items.map((i) => i.displayCurrency))
  const common = displays.size === 1 ? [...displays][0] : ''

  return (
    <div className="space-y-5">
      {!items.length ? (
        <div className="empty">
          <p>{tr('Anota lo que invertiste en cripto, oro, acciones, mercadería para revender o un proyecto propio. Cada retorno que registres como ingreso extra muestra cuánto falta para recuperarlo, y al terminarla ves si hubo ganancia o pérdida.')}</p>
          <button type="button" onClick={add} className="mt-4 inline-flex items-center gap-1.5 rounded-lg btn-primary px-3 py-2 text-sm font-medium"><Plus size={16} />{tr('Añadir inversión')}</button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented sound="off" label={tr('Vista de inversiones')} className="w-full sm:w-80" options={[['list', tr('Cartera')], ['stats', tr('Estadísticas')]]} value={view} onChange={setView} />
            <button type="button" onClick={add} className="flex items-center gap-1.5 rounded-lg btn-primary px-3 py-2 text-sm font-medium"><Plus size={16} strokeWidth={2.5} />{tr('Añadir')}</button>
          </div>

          <Totals totals={totals} money={money} currency={finance.currency} />

          {view === 'list' && (
            <>
              <Prices prices={prices} stocks={items.some((i) => i.status === 'active' && i.assetType === 'equity')} />
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="muted">{tr('Ver todas en')}</span>
                <Select label={tr('Ver todas en')} className={common ? 'w-24' : 'w-52'} value={common} onChange={(c) => c && run(invest.display(null, c))} options={[...(common ? [] : [['', tr('Cada una en la suya')]]), ...currencyCodes(finance.currency, common).map((c) => [c, c])]} />
              </div>
            </>
          )}
          {error && <p className="text-sm text-danger" role="alert">{error}</p>}

          {groups.map(([title, list]) => (
            <div key={title} className="space-y-3">
              <h2 className="section-title">{view === 'stats' ? tr('Estadísticas · {title}', { title: title.toLowerCase() }) : title}</h2>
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
          {prices.on && <p className="text-xs muted">{prices.hasKey ? trx('Precios: Coinbase, gold-api.com y Twelve Data. Tipos de cambio: <1>Frankfurter</1>, de referencia: el de tu banco o casa de cambio será otro.', { 1: (c) => <a className="text-accent hover:underline" href="https://frankfurter.dev" target="_blank" rel="noopener noreferrer">{c}</a> }) : trx('Precios: Coinbase, gold-api.com. Tipos de cambio: <1>Frankfurter</1>, de referencia: el de tu banco o casa de cambio será otro.', { 1: (c) => <a className="text-accent hover:underline" href="https://frankfurter.dev" target="_blank" rel="noopener noreferrer">{c}</a> })}</p>}
          <p className="text-xs muted">{tr('Describe lo que pasó con las cifras que registraste. No es asesoría financiera ni un pronóstico.')}</p>
        </>
      )}

      {modal?.type === 'edit' && <InvestmentModal item={item} finance={saved} today={today} api={invest} prices={prices} onClose={() => setModal(null)} onNeedCurrency={() => { setModal(null); onCurrency() }} />}
      {modal?.type === 'price' && item && <PriceModal item={item} finance={finance} api={invest} onClose={() => setModal(null)} />}
      {modal?.type === 'close' && item && <CloseModal item={item} finance={finance} today={today} api={invest} onClose={() => setModal(null)} />}
    </div>
  )
}

function Figure({ label, value, note, tone = '' }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs muted">{label}</dt>
      <dd className={`mt-0.5 break-words font-medium tabular-nums ${tone}`}>{value}</dd>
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
          <Figure label={trn(a.count, 'Invertido ({n} activa)', 'Invertido ({n} activas)')} value={money(a.cost)} />
          <Figure label={tr('Devuelto')} value={money(a.returned)} />
          <Figure label={tr('Valor actual')} value={a.count === a.unpriced ? tr('Sin precio') : money(a.value)} note={a.unpriced && a.count !== a.unpriced ? tr('sin {unpriced} sin precio', { unpriced: a.unpriced }) : ''} />
          {a.unpriced
            ? <Figure label={tr('Por recuperar')} value={money(Math.max(0, a.cost - a.returned))} note={tr('sin valor actual de todas')} />
            : <Figure label={tr('Resultado estimado')} value={signed(a.pnl)} />}
        </dl>
      )}
      {c.count > 0 && (
        <p className="tabular-nums">
          <span className="muted">{tr('Terminadas ({count}):', { count: c.count })}{' '}</span><span className="font-medium">{resultText(c.pnl, currency)}</span>
          <span className="block text-xs muted">{tr('{profit} con ganancia · {loss} con pérdida · {even} en tablas', { profit: c.profit, loss: c.loss, even: c.even })}</span>
        </p>
      )}
      {skipped > 0 && <p className="text-xs text-warn">{trn(skipped, '{n} registrada con otra moneda principal no se suma.', '{n} registradas con otra moneda principal no se suman.')}</p>}
    </div>
  )
}

function Prices({ prices, stocks }) {
  if (prices.on === null) return <PriceConsent prices={prices} />
  return (
    <div className="space-y-2">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <Switch checked={prices.on} onChange={prices.setOn} label={tr('Precios en línea')} />
      <span>{prices.on ? tr('Precios en línea activados') : tr('Precios en línea apagados')}</span>
      {prices.on && (
        <button type="button" className={`${rowAction} ml-auto`} onClick={prices.refresh} disabled={prices.busy} title={tr('Como mucho una vez por minuto')}>
          <RefreshCw size={14} className={prices.busy ? 'animate-spin' : ''} aria-hidden="true" />{prices.busy ? tr('Consultando…') : tr('Actualizar')}
        </button>
      )}
    </div>
    {prices.on && stocks && !PRICES_URL && <StockKey prices={prices} />}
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
  const failed = prices.failed[quoteKey(inv)]
  const per = quote?.per === 'total' ? tr('valor total') : unitName(inv.assetType, 'oz')
  const online = inv.assetType !== 'custom'
  const incomplete = !closed && !p.mismatch && online && quote?.per !== 'total' && (!inv.symbol || !inv.quantity) // registrada sin decir qué activo o cuánto
  const noKey = inv.assetType === 'equity' && !prices.hasKey && !PRICES_URL
  const each = unitCostText(conv(p.cost), inv.quantity, shown, inv)
  const notes = [shown !== p.currency && rateNote(finance, shown), p.value != null && quote.currency !== shown && rateNote(finance, quote.currency)].filter(Boolean)
  const gap = p.value == null ? 0 : rateGap(finance, quote.currency)
  const link = (label, onClick) => <button type="button" className="text-accent hover:underline" onClick={onClick}>{label}</button>

  return (
    <li className="card space-y-3 px-4 py-4 text-sm">
      <div>
        <h3 className="break-words font-medium">{inv.name}</h3>
        <p className="text-xs muted">{[typeName(inv), inv.assetType !== 'gold' && inv.symbol, inv.quantity && `${scaledText(inv.quantity)}${inv.unit ? ` ${inv.unit}` : ''}`, tr('compra {buyDate}', { buyDate: day(inv.buyDate) }), closed && tr('terminada {closedAt}', { closedAt: day(inv.closedAt) })].filter(Boolean).join(' · ')}</p>
      </div>

      {closed ? (
        <>
          <Outcome result={conv(p.pnl)} text={resultText(conv(p.pnl), shown)} />
          {p.drift && <p className="text-xs text-warn" role="status">{tr('Sus movimientos ya no coinciden con las cifras del cierre. Reábrela y vuelve a terminarla.')}</p>}
        </>
      ) : debt || (
        <div className="space-y-1.5">
          <Bar value={p.progress} max={100} color="rgb(var(--ok))" label={tr('{name}: {progress} % del costo recuperado', { name: inv.name, progress: p.progress })} />
          <p className="font-medium">{recoveryText(view)}</p>
          <p className="text-xs muted">{verdictText(view)}</p>
        </div>
      )}

      <dl className="grid grid-cols-2 gap-3">
        <Figure label={tr('Costo')} value={money(p.cost)} note={inv.buyCurrency !== shown ? tr('pagado: {costBasis}', { costBasis: formatMoney(inv.costBasis, inv.buyCurrency) }) : ''} />
        {each && <Figure label={tr('Costo unitario')} value={each} />}
        {inv.buyUnitPrice && <Figure label={tr('Precio al comprar')} value={priceText(inv.buyUnitPrice, inv.buyCurrency)} note={unitName(inv.assetType, inv.unit)} />}
        <Figure label={tr('Capital recuperado')} value={money(p.returned)} note={closed ? tr('incluye la venta') : pct(p.progress)} />
        {!closed && <Figure label={tr('Valor actual')} value={value ?? (p.mismatch ? tr('No se suma') : prices.busy && inv.symbol && inv.quantity ? tr('Consultando…') : tr('Sin valor'))} />}
        {!closed && !p.partial && <Figure label={p.pnl < 0 ? tr('Pérdida estimada') : p.pnl > 0 ? tr('Ganancia estimada') : tr('Resultado estimado')} tone={p.pnl > 0 ? 'text-ok' : p.pnl < 0 ? 'text-danger' : ''} value={`${view.pnl > 0 ? '+' : ''}${formatMoney(view.pnl, shown)} (${percent(p.roi)})`} note={p.returned > 0 ? tr('incluye lo devuelto') : ''} />}
      </dl>

      {!closed && (
        <div className="space-y-1 text-xs">
          <p className="muted">
            {quote && <span className="font-medium tabular-nums">{priceText(quote.price, quote.currency)} {per} · </span>}
            {statusText(quote)}
          </p>
          {incomplete ? <p className="text-warn">{trx('Falta indicar {x} para calcular su valor. {link}', { x: [!inv.symbol && tr('qué activo es'), !inv.quantity && tr('la cantidad')].filter(Boolean).join(tr(' y ')), link: link(tr('Completar'), () => open('edit')) })}</p>
            : !p.mismatch && NEEDS[p.needs] && !prices.busy && <p className="text-warn">{NEEDS[p.needs]}</p>}
          {!p.mismatch && p.needs && !NEEDS[p.needs] && !prices.busy && <p className="text-warn">{prices.failed[`${p.needs}>${p.currency}`] ? trx('No se pudo consultar el tipo de cambio de {needs}. {link}', { needs: p.needs, link: link(tr('Añadir en Tipos de cambio'), onRates) }) : trx('Falta el tipo de cambio de {needs}. {link}', { needs: p.needs, link: link(tr('Añadir en Tipos de cambio'), onRates) })}</p>}
          {failed && prices.on && <p className="text-warn" role="status">{FAIL_TEXT[failed]}</p>}
          {noKey && !quote && <p className="muted">{tr('Las acciones necesitan una clave gratuita de Twelve Data (arriba) o un precio a mano.')}</p>}
        </div>
      )}
      {!can && <p className="text-xs text-warn">{trx('Se muestra en {currency}: falta el tipo de cambio de {wanted}. {link}', { currency: p.currency, wanted, link: link(tr('Añadir en Tipos de cambio'), onRates) })}</p>}
      {notes.map((n) => <p key={n} className="text-xs muted tabular-nums">{tr('Convertido con {n}', { n })}</p>)}
      {gap !== 0 && <p className="text-xs text-warn">{gap > 0 ? trx('Tu tipo está {x} % por encima del de referencia de hoy (1 {currency} = {rate} {currency2}): esa diferencia cuenta en el resultado. {link}', { x: fmtDec(Math.abs(gap)), currency: quote.currency, rate: rateText(finance.autoRates[quote.currency].rate), currency2: finance.currency, link: link(tr('Cambiar o quitar el tuyo'), onRates) }) : trx('Tu tipo está {x} % por debajo del de referencia de hoy (1 {currency} = {rate} {currency2}): esa diferencia cuenta en el resultado. {link}', { x: fmtDec(Math.abs(gap)), currency: quote.currency, rate: rateText(finance.autoRates[quote.currency].rate), currency2: finance.currency, link: link(tr('Cambiar o quitar el tuyo'), onRates) })}</p>}

      <div className="flex items-center gap-2 text-xs">
        <span className="muted">{tr('Moneda de consulta')}</span>
        <Select label={tr('Moneda de consulta de {name}', { name: inv.name })} className="w-24" value={wanted} onChange={(c) => run(invest.display(inv.id, c))} options={currencyCodes(finance.currency, wanted).map((c) => [c, c])} />
      </div>

      <div className="flex flex-wrap items-center gap-1 border-t border-slate-200 pt-2 dark:border-ink-700">
        {!closed && <button type="button" className={rowAction} onClick={() => onReturn(inv)}>{tr('Registrar retorno')}</button>}
        {!closed && <button type="button" className={rowAction} onClick={() => open('price')}>{tr('Precio a mano')}</button>}
        {!closed && <button type="button" className={rowAction} onClick={() => open('close')}>{tr('Terminar inversión')}</button>}
        {closed && !reopening && <button type="button" className={rowAction} onClick={() => setReopening(true)}>{tr('Reabrir')}</button>}
        <button type="button" className={rowAction} onClick={() => open('edit')}>{tr('Editar')}</button>
        <HoldToDeleteButton exitTarget={null} className="icon-btn ml-auto h-9 w-9 hover:!text-danger" onConfirm={() => run(invest.remove(inv.id))} label={tr('Eliminar {name}', { name: inv.name })}
          hint={tr('Mantén pulsado para eliminar (sus ingresos y el gasto de la compra se quedan)')} confirmText={tr('¿Eliminar «{name}»?\nSus ingresos y el gasto de la compra se quedan en Finanzas. Si fue un error, elimina también ese gasto.', { name: inv.name })} />
      </div>
      {closed && reopening && (
        <div role="group" aria-label={tr('Reabrir inversión')} className="flex flex-wrap items-center gap-2 text-xs">
          <span className="min-w-0 flex-1">{inv.finalSettlement.recorded ? tr('¿Reabrirla? Se quita el ingreso de la venta.') : tr('¿Reabrirla?')}</span>
          <button type="button" className={rowAction} onClick={() => setReopening(false)}>{tr('Cancelar')}</button>
          <button type="button" className="rounded-lg border border-accent/50 px-2.5 py-1.5 text-xs font-medium hover:bg-accent/10" onClick={() => { setReopening(false); run(invest.reopen(inv.id)) }}>{tr('Sí, reabrir')}</button>
        </div>
      )}
    </li>
  )
}

const percent = (v) => `${v > 0 ? '+' : ''}${pct(fmtDec(v))}`

// Cifras en la moneda principal, desde la fecha de compra.
function StatsCard({ inv, p, debt }) {
  const money = (c) => formatMoney(c, p.currency)
  const closed = inv.status === 'closed'
  return (
    <li className="card space-y-3 px-4 py-4 text-sm">
      <div>
        <h3 className="break-words font-medium">{inv.name}</h3>
        <p className="text-xs muted">{trn(p.days, 'Desde {buyDate} · {n} día', 'Desde {buyDate} · {n} días', { buyDate: day(inv.buyDate) })}</p>
      </div>
      {closed ? <Outcome result={p.pnl} text={resultText(p.pnl, p.currency)} /> : debt || <p className="font-medium">{verdictText(p)}</p>}
      <dl className="grid grid-cols-2 gap-3">
        <Figure label={tr('Costo')} value={money(p.cost)} />
        <Figure label={tr('Devuelto')} value={money(p.returned)} />
        {!closed && <Figure label={tr('Valor actual')} value={p.value == null ? tr('Sin valor') : money(p.value)} />}
        {p.partial
          ? !debt && <Figure label={tr('Por recuperar')} value={money(p.missing)} note={tr('sin valor actual')} />
          : <Figure label={closed ? tr('Resultado final') : tr('Resultado estimado')} value={`${p.pnl > 0 ? '+' : ''}${money(p.pnl)}`} />}
        {!p.partial && <Figure label={tr('Rendimiento sobre el costo')} value={percent(p.roi)} note={tr('acumulado, no una promesa')} />}
        {p.yearly != null && <Figure label={tr('Promedio simple por año')} value={percent(p.yearly)} note={tr('de lo ya ocurrido')} />}
      </dl>
    </li>
  )
}

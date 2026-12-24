import { useEffect, useRef, useState } from 'react'
import { resolveAsset, resolveLocal } from './assets.js'
import { priceAtBuy, rateAt } from './buying.js'
import { loadPrices } from './prices.js'

const WAIT = 500 // ms sin escribir antes de consultar
const stillOn = () => loadPrices().on === true

// Resultado de una consulta mientras sus datos no cambien. key '': nada que pedir. ask(signal) -> valor.
// -> { status: 'idle' | 'busy' | 'ok' | 'failed', value, kind }
function useAsk(key, ask, wait = WAIT) {
  const [state, setState] = useState({ key: '', status: 'idle' })
  const live = useRef(ask)
  live.current = ask
  useEffect(() => {
    if (!key) return
    const ctl = new AbortController()
    const timer = setTimeout(async () => {
      if (!stillOn()) return
      try {
        const value = await live.current(ctl.signal)
        if (!ctl.signal.aborted) setState({ key, status: 'ok', value })
      } catch (e) {
        if (!ctl.signal.aborted) setState({ key, status: 'failed', kind: e.kind || 'invalid' })
      }
    }, wait)
    return () => { clearTimeout(timer); ctl.abort() }
  }, [key, wait])
  return !key ? { status: 'idle' } : state.key === key ? state : { status: 'busy' }
}

// Activo escrito en «Nombre»: { status: 'idle' | 'busy' | 'found' | 'choose' | 'none' | 'failed', asset, choices, kind }.
export function useAsset({ type, text, on, stockKey }) {
  const name = text.trim()
  const local = type === 'custom' ? null : resolveLocal(type, name)
  const known = local?.status === 'found'
  const remote = !known && on && name.length > 1 && (type === 'crypto' || (type === 'equity' && stockKey))
  const r = useAsk(remote ? `${type}|${name.toLowerCase()}` : '', (signal) => resolveAsset({ type, text: name, key: stockKey }, { signal }))
  if (known) return local
  if (r.status === 'ok') return r.value || { status: 'none', choices: [] }
  return local || { status: r.status, kind: r.kind, choices: [] }
}

// Precio por unidad en la fecha de compra (buying.js). want: false si no hace falta. again: cambiarlo vuelve a pedirlo. value: { unitPrice, quote, fx }.
export function useBuyPrice({ again, want, asset, day, today, buyCurrency, finance, prices, absorb }) {
  const key = want && asset.symbol && day && day <= today ? JSON.stringify([again, asset, day, buyCurrency, finance.currency, finance.rates?.USD?.rate, finance.rates?.[buyCurrency]?.rate, prices.key]) : ''
  return useAsk(key, async (signal) => {
    const r = await priceAtBuy({ asset, day, today, buyCurrency, finance }, loadPrices(), { signal })
    if (!signal.aborted) absorb(r)
    return r
  })
}

// Tipo de cambio de la moneda de compra en esa fecha, para proponerlo. value: { rate, date, source }.
export function useBuyRate({ want, currency, day, today, finance, absorb }) {
  const key = want && currency !== finance.currency && day && day <= today ? JSON.stringify([currency, finance.currency, day, finance.rates?.[currency]?.rate]) : ''
  return useAsk(key, async (signal) => {
    const r = await rateAt({ currency, day, today, finance }, loadPrices(), { signal })
    if (!signal.aborted) absorb(r)
    return r
  }, 0)
}

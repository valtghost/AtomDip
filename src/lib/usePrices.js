import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isStockKey, loadPrices, PRICES_KEY, quoteFor, refreshPrices, savePrices, TERMS, validatePrices, withRates } from './prices.js'

const TICK = 5 * 60_000 // con la vista abierta y visible se revisa qué caducó; lo reciente no se vuelve a pedir

// Precios de las inversiones y tipos de cambio. Montar SOLO dentro de la vista de Inversiones: consulta mientras está abierta y visible,
// nunca en segundo plano. on null: mostrar PRICE_NOTICE y preguntar (setOn); hasta entonces no sale ninguna petición.
// -> { on, setOn(bool), hasKey, setKey(texto) -> bool, busy, failed: { clave: error }, refresh(), quoteOf(inv), prices, absorb({ quotes, rates }), finance }
// finance: la misma, con los tipos automáticos para calcular (no se guarda).
export function usePrices(items, finance) {
  const [prices, setPrices] = useState(loadPrices)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState({})
  const live = useRef({})
  live.current = { items, base: finance.currency }
  const alive = useRef(null)
  const again = useRef(false)

  // Otra pestaña pudo guardar algo, o apagarlos: se parte siempre de lo guardado.
  const absorb = useCallback(({ quotes = {}, rates = {} }) => {
    const now = loadPrices()
    const next = validatePrices({ ...now, quotes: { ...now.quotes, ...quotes }, rates: { ...now.rates, ...rates } })
    if (Object.keys(quotes).length || Object.keys(rates).length) savePrices(next)
    setPrices(next)
  }, [])

  const run = useCallback(async (force) => {
    if (alive.current) { again.current = true; return }
    if (loadPrices().on !== true) return
    const ctl = new AbortController()
    alive.current = ctl
    setBusy(true)
    try {
      const r = await refreshPrices(live.current.items, loadPrices(), { force, base: live.current.base, signal: ctl.signal, allowed: () => loadPrices().on === true })
      if (!ctl.signal.aborted) { absorb(r); setFailed(r.failed) }
    } finally {
      if (alive.current === ctl) {
        alive.current = null
        setBusy(false)
        if (again.current) { again.current = false; run(false) } // algo cambió a media consulta
      }
    }
  }, [absorb])

  // Un activo o una moneda nueva también se consulta; lo demás sigue en caché.
  const wanted = useMemo(() => JSON.stringify([items.map((i) => [i.status, i.assetType, i.symbol, i.displayCurrency, i.manual?.currency]).sort(), finance.currency]), [items, finance.currency])
  useEffect(() => { run(false) }, [run, wanted, prices.on, prices.key])
  useEffect(() => {
    const check = () => { if (!document.hidden) run(false) }
    const timer = setInterval(check, TICK)
    document.addEventListener('visibilitychange', check)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); alive.current?.abort(); alive.current = null; again.current = false }
  }, [run])
  useEffect(() => {
    const onStorage = (e) => { if (e.key === PRICES_KEY) setPrices(loadPrices()) }
    const onReload = () => setPrices(loadPrices()) // «Empezar de 0» vacía la caché
    window.addEventListener('storage', onStorage)
    window.addEventListener('atomdip:reload', onReload)
    return () => { window.removeEventListener('storage', onStorage); window.removeEventListener('atomdip:reload', onReload) }
  }, [])

  const setOn = useCallback((on) => {
    const next = { ...loadPrices(), on: on === true, terms: TERMS }
    savePrices(next)
    if (!next.on) { alive.current?.abort(); alive.current = null; again.current = false; setBusy(false); setFailed({}) }
    setPrices(next)
  }, [])
  // Clave de Twelve Data; '' la borra. false: no es válida o no se pudo guardar.
  const setKey = useCallback((text) => {
    const key = String(text).trim()
    if (key && !isStockKey(key)) return false
    const next = { ...loadPrices(), key }
    if (!savePrices(next)) return false
    setPrices(next)
    return true
  }, [])
  const refresh = useCallback(() => run(true), [run])
  const quoteOf = useCallback((inv) => quoteFor(inv, prices), [prices])
  const valued = useMemo(() => withRates(finance, prices), [finance, prices])
  return { on: prices.on, setOn, hasKey: !!prices.key, setKey, busy, failed, refresh, quoteOf, prices, absorb, finance: valued }
}

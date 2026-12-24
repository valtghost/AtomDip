import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { loadPrices, PRICES_KEY, quoteFor, refreshPrices, savePrices, validatePrices } from './prices.js'

// Precios de las inversiones. Montar SOLO dentro de la vista de Inversiones: consulta al abrirla y al pulsar «Actualizar», nunca
// en segundo plano. on null: mostrar PRICE_NOTICE y preguntar (setOn); hasta entonces no sale ninguna petición.
// -> { on, setOn(bool), busy, failed: { clave: error }, refresh(), quoteOf(inv) }
export function usePrices(items) {
  const [prices, setPrices] = useState(loadPrices)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState({})
  const live = useRef({})
  live.current.items = items
  const alive = useRef(null)

  const run = useCallback(async (force) => {
    if (alive.current || loadPrices().on !== true) return
    const ctl = new AbortController()
    alive.current = ctl
    setBusy(true)
    try {
      const r = await refreshPrices(live.current.items, loadPrices(), { force, signal: ctl.signal, allowed: () => loadPrices().on === true })
      const now = loadPrices() // otra pestaña pudo guardar algo, o apagarlos
      const next = validatePrices({ on: now.on, quotes: { ...now.quotes, ...r.quotes } })
      if (Object.keys(r.quotes).length) savePrices(next)
      if (!ctl.signal.aborted) { setPrices(next); setFailed(r.failed) }
    } finally {
      if (alive.current === ctl) { alive.current = null; setBusy(false) }
    }
  }, [])

  // Un activo nuevo o con otro símbolo también se consulta; los demás siguen en caché.
  const wanted = useMemo(() => items.filter((i) => i.status === 'active' && i.symbol).map((i) => `${i.assetType}:${i.symbol}`).sort().join(), [items])
  useEffect(() => { run(false) }, [run, wanted, prices.on])
  useEffect(() => () => { alive.current?.abort(); alive.current = null }, [])
  useEffect(() => {
    const onStorage = (e) => { if (e.key === PRICES_KEY) setPrices(loadPrices()) }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const setOn = useCallback((on) => {
    const next = { ...loadPrices(), on: on === true }
    savePrices(next)
    if (!next.on) { alive.current?.abort(); alive.current = null; setBusy(false); setFailed({}) }
    setPrices(next)
  }, [])
  const refresh = useCallback(() => run(true), [run])
  const quoteOf = useCallback((inv) => quoteFor(inv, prices), [prices])
  return { on: prices.on, setOn, busy, failed, refresh, quoteOf }
}

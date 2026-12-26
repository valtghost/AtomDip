// Metas, notas, resúmenes anuales, inversiones, deudas, perfil, alimentación y sueño en localStorage. Como useStats: cada cambio parte de lo guardado, no de lo que hay en
// pantalla (otra pestaña o la sincronización pueden haberlo cambiado), y lo dañado se aparta en vez de perderse.
import { useCallback, useEffect, useState } from 'react'
import { markSuspect } from './cloud/suspect.js'
import { tr } from './i18n.js'

export const GOALS_KEY = 'atomdip:goals:v1'
export const NOTES_KEY = 'atomdip:notes:v1'
export const YEARS_KEY = 'atomdip:years:v1'
export const INVESTMENTS_KEY = 'atomdip:investments:v1'
export const DEBTS_KEY = 'atomdip:debts:v1'
export const PROFILE_KEY = 'atomdip:profile:v1'
export const FOOD_KEY = 'atomdip:food:v1'
export const SLEEP_KEY = 'atomdip:sleep:v1'

// -> { value, error }
export function readSection(key, validate, store = localStorage) {
  let raw = null
  try { raw = store.getItem(key) } catch { return { value: validate(null), error: null } } // useStore ya avisa
  if (!raw) return { value: validate(null), error: null }
  try {
    return { value: validate(JSON.parse(raw)), error: null }
  } catch {
    markSuspect()
    let copied = true
    try { store.setItem(`${key}:corrupt-${Date.now()}`, raw); store.removeItem(key) } catch { copied = false }
    return { value: validate(null), error: copied ? tr('Unos datos guardados estaban dañados; se guardó una copia en este navegador y empiezan vacíos. Si tienes un respaldo, impórtalo.') : tr('Unos datos guardados estaban dañados y empiezan vacíos. Si tienes un respaldo, impórtalo.') }
  }
}

// fn(valor) -> valor nuevo, o lanza Error legible. -> { ok, value } | { ok: false, error }
export function updateSection(key, validate, fn, store = localStorage) {
  try {
    const now = readSection(key, validate, store).value
    const next = fn(now)
    if (next !== now) {
      try { store.setItem(key, JSON.stringify(next)) } catch { throw new Error(tr('No se pudo guardar: el almacenamiento del navegador está lleno o bloqueado.')) }
    }
    return { ok: true, value: next }
  } catch (e) {
    return { ok: false, error: e.message }
  }
}

// -> [valor, update(fn), { error, dismiss }]
export function useSection(key, validate) {
  const [state, setState] = useState(() => readSection(key, validate))
  useEffect(() => {
    const reload = () => setState((s) => ({ ...s, value: readSection(key, validate).value }))
    const onStorage = (e) => { if (e.key === key) reload() }
    window.addEventListener('storage', onStorage)
    window.addEventListener('atomdip:reload', reload)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('atomdip:reload', reload)
    }
  }, [key, validate])
  const update = useCallback((fn) => {
    const r = updateSection(key, validate, fn)
    if (r.ok) setState((s) => ({ ...s, value: r.value }))
    return r
  }, [key, validate])
  const dismiss = useCallback(() => setState((s) => ({ ...s, error: null })), [])
  return [state.value, update, { error: state.error, dismiss }]
}

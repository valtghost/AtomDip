import { useCallback, useEffect, useRef, useState } from 'react'
import { toKey } from './dates.js'
import { uid } from './habits.js'
import { blockFrom, blockName } from './schedule.js'
import { askSound } from './useUiSound.js'
import { tr } from './i18n.js'

const SHOWN = 10000 // ms para deshacer

// Programar desde una nota. Vive en App para que el aviso con «Deshacer» siga ahí al cambiar de pestaña. Cada bloque creado se puede deshacer por
// separado, del último al primero.
export function usePlan({ habits, saveHabits, saveError, deleteHabits }) {
  const live = useRef(null)
  live.current = { habits, saveHabits, saveError, deleteHabits }
  const [toast, setToast] = useState(null) // { made: [{ id, name, date, time }], text? , error? }
  const [asking, setAsking] = useState(null) // formulario «Programar a las…»: { text, date? }
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), SHOWN)
    return () => clearTimeout(t)
  }, [toast])

  const fail = useCallback((error) => { setToast((t) => ({ made: t?.made || [], error })); return { ok: false, error } }, [])
  // quiet: el error lo enseña quien llama (el formulario).
  const schedule = useCallback((text, slot, { quiet = false } = {}) => {
    const bad = (error) => (quiet ? { ok: false, error } : fail(error))
    try {
      const { habit, same } = blockFrom(text, slot, { habits: live.current.habits, today: toKey(new Date()), id: uid() })
      if (same) { setToast((t) => ({ made: t?.made || [], text: tr('«{name}» ya estaba programado a esa hora.', { name: habit.name }) })); return { ok: true, same } }
      const error = live.current.saveError(habit)
      if (error) return bad(error)
      live.current.saveHabits([habit])
      askSound('confirm')
      setToast((t) => ({ made: [...(t?.made || []), { id: habit.newId, name: habit.name, ...slot }] }))
      return { ok: true }
    } catch (e) { return bad(e.message) }
  }, [fail])
  const undo = useCallback(() => {
    const made = toast?.made || []
    const last = made.at(-1)
    if (!last) return
    live.current.deleteHabits([last.id])
    setToast({ made: made.slice(0, -1), text: tr('Se quitó «{name}» del calendario.', { name: last.name }) })
  }, [toast])
  const ask = useCallback((req) => {
    if (!blockName(req.text)) return fail(tr('No hay texto que programar.'))
    if (req.date && req.date < toKey(new Date())) return fail(tr('Ese día ya cerró. Elige hoy o una fecha futura.'))
    setAsking(req)
  }, [fail])
  return { schedule, undo, toast, dismiss: useCallback(() => setToast(null), []), ask, asking, closeAsk: useCallback(() => setAsking(null), []) }
}

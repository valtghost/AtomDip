import { useEffect, useRef, useSyncExternalStore } from 'react'
import { createFocusEngine } from '../audio/focusSoundEngine.js'
import { blockEnded, cleanFocus, readFocus, saveFocus } from '../audio/focusSounds.js'
import { onRing } from './alarm.js'

// Un motor para toda la app: sigue sonando al cambiar de pestaña, y los controles de Hoy, del temporizador y del panel son los mismos.
const engine = createFocusEngine()
let prefs = null // se lee al usarlo por primera vez; después manda lo de esta pestaña
let open = false
let shot = null
const subs = new Set()
const emit = () => { shot = null; subs.forEach((fn) => fn()) }
engine.subscribe(emit)

const current = () => (prefs ??= readFocus())
const change = (patch) => { prefs = cleanFocus({ ...current(), ...patch }); saveFocus(prefs); emit() }
const snapshot = () => (shot ??= { ...current(), ...engine.snapshot(), open })
const subscribe = (fn) => { subs.add(fn); return () => subs.delete(fn) }

const play = () => { engine.setVolume(current().volume); engine.play(current().track) }
export const focusSound = {
  toggle: () => (engine.snapshot().status === 'playing' ? engine.pause() : play()),
  // Elegir pista no la hace sonar; si ya sonaba, cambia con un fundido.
  pick(track) { change({ track }); if (engine.snapshot().status === 'playing') engine.play(track) },
  setVolume(volume) { change({ volume }); engine.setVolume(current().volume) },
  mute: () => engine.mute(!engine.snapshot().muted),
  setEndPause: (endPause) => change({ endPause }),
  show(on) { open = on; emit() },
}
export const useFocusSound = () => useSyncExternalStore(subscribe, snapshot, snapshot)

// En App: para el sonido al terminar el bloque, lo baja durante la alarma y suelta el audio al desmontar.
export function useFocusTimers(runs) {
  const before = useRef(runs)
  useEffect(() => {
    if (current().endPause && blockEnded(before.current, runs)) engine.pause()
    before.current = runs
  }, [runs])
  useEffect(() => {
    const off = onRing(engine.duck)
    return () => { off(); engine.dispose() }
  }, [])
}

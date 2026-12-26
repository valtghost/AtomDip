import { useEffect } from 'react'
import { cleanUiSound, createUiSounds, soundOf, SUBMIT_WAIT, UI_SOUND_KEY } from '../audio/uiSounds.js'
import { createPref } from './pref.js'

export const uiSoundPref = createPref(UI_SOUND_KEY, cleanUiSound)
const player = createUiSounds({ prefs: uiSoundPref.get })
// Para lo que no es un simple toque: askSound('confirm') al guardar, 'nav' al cambiar de apartado, 'alert' con un aviso.
export const askSound = player.ask

// Un solo escuchador para toda la app: ningún botón tiene que saber que suena.
export function useUiSounds() {
  useEffect(() => {
    const click = (e) => { if (e.isTrusted) player.press(soundOf(e.target), e.target.closest?.('button')?.type === 'submit' ? SUBMIT_WAIT : 0) }
    const touch = (e) => {
      if (!e.isTrusted) return
      player.touch()
      if (e.pointerType === 'mouse' && soundOf(e.target)) player.warm()
    }
    const hide = () => { if (document.hidden) player.stop() }
    document.addEventListener('click', click, true)
    document.addEventListener('pointerdown', touch, { capture: true, passive: true })
    document.addEventListener('keydown', touch, true)
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('click', click, true)
      document.removeEventListener('pointerdown', touch, true)
      document.removeEventListener('keydown', touch, true)
      document.removeEventListener('visibilitychange', hide)
      player.stop()
    }
  }, [])
}

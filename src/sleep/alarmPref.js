// Cómo avisa este navegador (no va en la cuenta): sonar o no aquí, notificación y si ya se leyó el aviso de la primera alarma.
import { createPref } from '../lib/pref.js'

export const ALARM_PREF_KEY = 'atomdip:alarm-pref:v1'
export const alarmPref = createPref(ALARM_PREF_KEY, (x) => ({ ring: x?.ring !== false, notify: x?.notify === true, told: x?.told === true }))

export const canNotify = () => typeof Notification !== 'undefined' && Notification.permission !== 'denied'
export const mayNotify = () => typeof Notification !== 'undefined' && Notification.permission === 'granted'
// Desde un botón: los navegadores solo dejan preguntar así. -> ¿quedó activada?
export async function askNotify() {
  try { const p = await Notification.requestPermission(); alarmPref.set({ notify: p === 'granted' }); return p === 'granted' } catch { return false }
}

// Solo si la pestaña no está a la vista. Con el service worker, que es lo que admite el móvil; si no hay, directa.
export async function notify(ring, title, body) {
  if (!mayNotify() || !alarmPref.get().notify || document.visibilityState === 'visible') return
  const opts = { body, tag: ring.key, renotify: true, requireInteraction: true, icon: './icons/icon-192.png' }
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg) await reg.showNotification(title, opts)
    else new Notification(title, opts).onclick = () => window.focus()
  } catch {}
}
export async function closeNotice(key) {
  try { const reg = await navigator.serviceWorker?.getRegistration(); (await reg?.getNotifications({ tag: key }))?.forEach((n) => n.close()) } catch {}
}

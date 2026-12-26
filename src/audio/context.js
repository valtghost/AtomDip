// Un solo AudioContext para toda la app (alarma, sonidos de enfoque y lo que venga). Los navegadores limitan cuántos puede haber, y así el
// desbloqueo de un gesto vale para todos.
//   openAudio('quien')   dentro de un gesto: lo crea o lo reanuda y apunta a ese usuario -> contexto, o null si no hay Web Audio
//   leaveAudio('quien')  cuando ya no queda ninguno, se suspende: el equipo no mantiene el audio activo
//   closeAudio()         lo cierra del todo, solo si nadie lo usa
let ctx = null
let asleep = false // se pidió suspender: hasta que se cumple, ctx.state sigue diciendo «running»
const users = new Set()
const watchers = new Set()

export const audioContext = () => ctx
export const audioReady = () => ctx?.state === 'running' && !asleep

// Avisa de cada cambio de estado (también si lo interrumpe el sistema: llamada, pantalla bloqueada). -> dejar de escuchar
export function watchAudio(fn) {
  watchers.add(fn)
  return () => watchers.delete(fn)
}

export async function wakeAudio() {
  asleep = false
  try { await ctx?.resume() } catch {}
}

export function openAudio(user) {
  try {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!AC) return null
    if (!ctx || ctx.state === 'closed') {
      ctx = new AC()
      asleep = false
      ctx.onstatechange = () => watchers.forEach((fn) => fn())
    }
    users.add(user)
    if (!audioReady()) {
      wakeAudio()
      // iOS solo se desbloquea del todo si algo suena dentro del gesto: una muestra en silencio.
      const src = ctx.createBufferSource()
      src.buffer = ctx.createBuffer(1, 1, 22050)
      src.connect(ctx.destination)
      src.start()
    }
    return ctx
  } catch { return null }
}

export function leaveAudio(user) {
  users.delete(user)
  if (users.size || !ctx || ctx.state === 'closed') return
  asleep = true
  ctx.suspend().catch(() => {})
}

export function closeAudio() {
  if (users.size || !ctx) return
  const old = ctx
  ctx = null
  old.onstatechange = null
  if (old.state !== 'closed') old.close().catch(() => {})
}

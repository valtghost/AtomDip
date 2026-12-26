// Alarma sintetizada con Web Audio (sin archivos). El navegador solo deja sonar si el AudioContext se crea
// o reanuda en un gesto del usuario: unlockAudio() se llama al pulsar Iniciar o Confirmar.
// El contexto es el de toda la app (audio/context.js).
import { audioContext, audioReady, leaveAudio, openAudio, wakeAudio } from '../audio/context.js'

let playing = null
const ringers = new Set()

export { audioReady }
export const unlockAudio = () => { openAudio('alarm') }
// Sin cuentas en marcha no hace falta mantener el audio del equipo activo (si aún suena la alarma, o un sonido de enfoque, sigue).
export const idleAudio = () => leaveAudio('alarm')

// fn(true) al empezar a sonar y fn(false) al callar. -> dejar de escuchar
export function onRing(fn) {
  ringers.add(fn)
  return () => ringers.delete(fn)
}
const ring = (on) => ringers.forEach((fn) => fn(on))

const NOTES = [659.25, 830.61, 987.77, 1318.51] // mi mayor, ascendente
const ROUNDS = 7
const ROUND_S = 1.7

// Una campanilla: seno con dos armónicos que se apagan antes.
function chime(ctx, out, freq, at) {
  for (const [mult, vol, len] of [[1, .5, .9], [2, .14, .45], [4.02, .05, .16]]) {
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.frequency.value = freq * mult
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(vol, at + .008)
    g.gain.exponentialRampToValueAtTime(.0001, at + len)
    osc.connect(g).connect(out)
    osc.start(at)
    osc.stop(at + len + .05)
  }
}

// Suena una vez (~12 s, de suave a normal). -> true si pudo sonar.
export async function playAlarm() {
  if (!audioContext()) return false
  if (!audioReady()) await Promise.race([wakeAudio(), new Promise((r) => setTimeout(r, 400))])
  if (!audioReady()) return false
  stopAlarm()
  const ctx = openAudio('ring')
  const master = ctx.createGain()
  master.connect(ctx.destination)
  const t0 = ctx.currentTime + .05
  master.gain.setValueAtTime(.25, t0)
  master.gain.linearRampToValueAtTime(.7, t0 + ROUND_S * 3)
  for (let r = 0; r < ROUNDS; r++) NOTES.forEach((f, i) => chime(ctx, master, f, t0 + r * ROUND_S + i * .14))
  const me = { master, timer: setTimeout(() => { if (playing === me) { playing = null; master.disconnect(); leaveAudio('ring'); ring(false) } }, ROUNDS * ROUND_S * 1000 + 500) }
  playing = me
  ring(true)
  return true
}

export function stopAlarm() {
  if (!playing) return
  const ctx = audioContext()
  const { master, timer } = playing
  playing = null
  clearTimeout(timer)
  try {
    master.gain.cancelScheduledValues(ctx.currentTime)
    master.gain.setTargetAtTime(0, ctx.currentTime, .03)
  } catch {}
  ring(false)
  setTimeout(() => { master.disconnect(); if (!playing) leaveAudio('ring') }, 250)
}

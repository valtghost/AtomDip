// Alarma sintetizada con Web Audio (sin archivos). El navegador solo deja sonar si el AudioContext se crea
// o reanuda en un gesto del usuario: unlockAudio() se llama al pulsar Iniciar o Confirmar.
// El contexto es el de toda la app (audio/context.js).
//
// Suena una sola cosa a la vez, y cada una tiene dueño: 'timer' (fin de un temporizador), 'clock' (alarmas de sleep/) o 'test' (probar un tono).
// La del reloj manda: mientras suena, el fin de un temporizador solo se ve. Cada dueño calla lo suyo, nunca lo de otro.
import { audioContext, audioReady, leaveAudio, openAudio, wakeAudio } from '../audio/context.js'
import { toneBuffer } from '../audio/tones.js'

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

// owner 'timer': una vez (~12 s, de suave a normal). 'clock': tone, sin parar hasta stopAlarm('clock') y subiendo poco a poco. 'test': tone, 4 s.
// -> true si pudo sonar (o si ya suena la del reloj).
export async function playAlarm({ owner = 'timer', tone = 'bells' } = {}) {
  if (owner !== 'clock' && playing?.owner === 'clock') return true
  if (owner === 'timer' ? !audioContext() : !openAudio('ring')) return false
  if (!audioReady()) await Promise.race([wakeAudio(), new Promise((r) => setTimeout(r, 400))])
  if (!audioReady()) { if (!playing) leaveAudio('ring'); return false }
  if (owner !== 'clock' && playing?.owner === 'clock') return true // empezó mientras se esperaba
  silence()
  const ctx = openAudio('ring')
  const master = ctx.createGain()
  master.connect(ctx.destination)
  const t0 = ctx.currentTime + .05
  const [low, high, rise] = owner === 'clock' ? [.12, .85, 20] : [.25, .7, ROUND_S * 3]
  master.gain.setValueAtTime(low, t0)
  master.gain.linearRampToValueAtTime(high, t0 + (owner === 'test' ? .5 : rise))
  const me = { owner, master }
  if (owner === 'timer') for (let r = 0; r < ROUNDS; r++) NOTES.forEach((f, i) => chime(ctx, master, f, t0 + r * ROUND_S + i * .14))
  else {
    me.source = ctx.createBufferSource()
    me.source.buffer = toneBuffer(ctx, tone)
    me.source.loop = true
    me.source.connect(master)
    me.source.start(t0)
  }
  if (owner !== 'clock') me.timer = setTimeout(() => { if (playing === me) silence() }, owner === 'timer' ? ROUNDS * ROUND_S * 1000 + 500 : 4000)
  playing = me
  ring(true)
  return true
}

export const ringingFor = () => playing?.owner || ''
export function stopAlarm(owner = 'timer') { if (playing?.owner === owner) silence() }

function silence() {
  if (!playing) return
  const ctx = audioContext()
  const { master, timer, source } = playing
  playing = null
  clearTimeout(timer)
  try {
    master.gain.cancelScheduledValues(ctx.currentTime)
    master.gain.setTargetAtTime(0, ctx.currentTime, .03)
  } catch {}
  ring(false)
  setTimeout(() => { try { source?.stop() } catch {} master.disconnect(); if (!playing) leaveAudio('ring') }, 250)
}

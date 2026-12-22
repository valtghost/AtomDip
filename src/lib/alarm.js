// Alarma sintetizada con Web Audio (sin archivos). El navegador solo deja sonar si el AudioContext se crea
// o reanuda en un gesto del usuario: unlockAudio() se llama al pulsar Iniciar o Confirmar.
let ctx = null
let playing = null

export function unlockAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    if (!ctx || ctx.state === 'closed') ctx = new AC()
    if (ctx.state !== 'running') ctx.resume().catch(() => {})
    // iOS solo se desbloquea del todo si algo suena dentro del gesto: una muestra en silencio.
    const src = ctx.createBufferSource()
    src.buffer = ctx.createBuffer(1, 1, 22050)
    src.connect(ctx.destination)
    src.start()
  } catch {}
}
export const audioReady = () => ctx?.state === 'running'
// Sin cuentas en marcha no hace falta mantener el audio del equipo activo.
export function idleAudio() {
  if (ctx?.state === 'running' && !playing) ctx.suspend().catch(() => {})
}

const NOTES = [659.25, 830.61, 987.77, 1318.51] // mi mayor, ascendente
const ROUNDS = 7
const ROUND_S = 1.7

// Una campanilla: seno con dos armónicos que se apagan antes.
function chime(out, freq, at) {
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
  if (!ctx) return false
  if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))])
  if (ctx.state !== 'running') return false
  stopAlarm()
  const master = ctx.createGain()
  master.connect(ctx.destination)
  const t0 = ctx.currentTime + .05
  master.gain.setValueAtTime(.25, t0)
  master.gain.linearRampToValueAtTime(.7, t0 + ROUND_S * 3)
  for (let r = 0; r < ROUNDS; r++) NOTES.forEach((f, i) => chime(master, f, t0 + r * ROUND_S + i * .14))
  const me = { master, timer: setTimeout(() => { if (playing === me) { playing = null; master.disconnect() } }, ROUNDS * ROUND_S * 1000 + 500) }
  playing = me
  return true
}

export function stopAlarm() {
  if (!playing) return
  const { master, timer } = playing
  playing = null
  clearTimeout(timer)
  try {
    master.gain.cancelScheduledValues(ctx.currentTime)
    master.gain.setTargetAtTime(0, ctx.currentTime, .03)
  } catch {}
  setTimeout(() => master.disconnect(), 250)
}

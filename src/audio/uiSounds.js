// Sonidos de interfaz: gestos breves sintetizados con Web Audio, en el AudioContext de toda la app (context.js). Sin archivos.
//
// Un gesto, un sonido: el toque pide el suyo y espera a que acaben los manejadores del clic. Si ese mismo clic guarda algo o
// completa el día, suena solo lo más importante (RANK). Cambiar de pestaña o de apartado no suena: ni un sonido propio ni el del toque.
import { audioContext, audioReady, leaveAudio, openAudio, wakeAudio } from './context.js'

export const UI_SOUND_KEY = 'atomdip:ui-sound' // { on, volume: 0-100 }
export function cleanUiSound(x) {
  return { on: x?.on !== false, volume: Number.isFinite(x?.volume) ? Math.round(Math.min(100, Math.max(0, x.volume))) : 40 }
}

export const RANK = { tick: 0, tap: 1, check: 2, confirm: 3, alert: 4 }
export const COOLDOWN = 70 // ms entre dos sonidos
export const SUBMIT_WAIT = 180 // ms: lo que se espera al guardar un formulario, por si se confirma
const LATE = { tick: 90, tap: 200, check: 200, confirm: 1000, alert: 1000 } // más tarde que esto, mejor callar
const IDLE = 20000 // ms sin sonar para soltar el audio

// Después de pintar la respuesta al clic en curso.
const afterPaint = (fn) => (globalThis.requestAnimationFrame ? requestAnimationFrame(() => setTimeout(fn, 0)) : setTimeout(fn, 0))

const peak = (volume) => 0.5 * (volume / 100) ** 2 // al 40 % por defecto, unos -26 dBFS de pico como mucho

// ---------- Síntesis ----------

function tone(ctx, out, t, { from, to = from, len, vol, attack = 0.003 }) {
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.frequency.setValueAtTime(from, t)
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + len)
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(vol, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + len)
  osc.connect(g)
  g.connect(out)
  osc.start(t)
  osc.stop(t + len + 0.01)
  return osc
}

let noise = null // { ctx, buffer }: 0,2 s de ruido, una sola vez
function burst(ctx, out, t, { from, len, vol, attack = 0.001 }) {
  if (noise?.ctx !== ctx) {
    const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.2), ctx.sampleRate)
    const x = buffer.getChannelData(0)
    for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1
    noise = { ctx, buffer }
  }
  const src = ctx.createBufferSource()
  const f = ctx.createBiquadFilter()
  const g = ctx.createGain()
  src.buffer = noise.buffer
  f.type = 'lowpass'
  f.frequency.setValueAtTime(from, t)
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(vol, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + len)
  src.connect(f)
  f.connect(g)
  g.connect(out)
  src.start(t)
  src.stop(t + len + 0.01)
  return src
}

// Cada receta devuelve la fuente que termina la última.
const RECIPE = {
  tick: (c, o, t) => { burst(c, o, t, { from: 3200, len: 0.008, vol: 0.32 }); return tone(c, o, t, { from: 420, to: 300, len: 0.022, vol: 0.26 }) }, // un diente de la rueda
  tap: (c, o, t) => { burst(c, o, t, { from: 1800, len: 0.014, vol: 0.45 }); return tone(c, o, t, { from: 240, to: 150, len: 0.05, vol: 0.55 }) }, // clic seco y cálido
  check: (c, o, t) => { burst(c, o, t, { from: 2200, len: 0.012, vol: 0.4 }); tone(c, o, t, { from: 300, to: 200, len: 0.045, vol: 0.45 }); return tone(c, o, t + 0.018, { from: 587, len: 0.09, vol: 0.22 }) },
  confirm: (c, o, t) => { tone(c, o, t, { from: 523.25, len: 0.17, vol: 0.38, attack: 0.008 }); return tone(c, o, t + 0.085, { from: 783.99, len: 0.28, vol: 0.32, attack: 0.008 }) },
  alert: (c, o, t) => { tone(c, o, t, { from: 440, len: 0.18, vol: 0.38, attack: 0.012 }); return tone(c, o, t + 0.12, { from: 349.23, len: 0.28, vol: 0.34, attack: 0.012 }) },
}
export function synth(ctx, kind, volume, t = ctx.currentTime + 0.003) {
  const out = ctx.createGain()
  out.gain.setValueAtTime(peak(volume), t)
  out.connect(ctx.destination)
  RECIPE[kind](ctx, out, t).onended = () => out.disconnect()
}

// ---------- Qué suena al pulsar ----------

// el: elemento del clic, antes de que la app reaccione -> 'tap' | 'check' | null
export function soundOf(el) {
  const x = el?.closest?.('button, a[href], summary, input, label, [role="option"]')
  if (!x || x.disabled || x.getAttribute('aria-disabled') === 'true' || x.closest('[data-sound="off"], [data-hold="done"]')) return null
  if (x.matches('label')) return x.control ? null : 'tap' // el clic en su campo llega después y es el que cuenta
  if (x.matches('input')) return x.type === 'checkbox' ? (x.checked ? 'check' : 'tap') : /^(?:radio|button|submit)$/.test(x.type) ? 'tap' : null
  return x.matches('[aria-pressed="false"], [role="switch"][aria-checked="false"]') ? 'check' : 'tap'
}

// ---------- Reproductor ----------

// prefs(): { on, volume }. Nada se crea hasta el primer clic con el sonido encendido.
export function createUiSounds({ prefs, now = () => performance.now(), hidden = () => !!globalThis.document?.hidden }) {
  let want = null
  let timer = 0
  let rest = 0
  let last = -Infinity
  let lastRank = 0
  let gesture = -Infinity
  const keep = () => { clearTimeout(rest); rest = setTimeout(() => leaveAudio('ui'), IDLE) }
  const quiet = () => { const { on, volume } = prefs(); return !on || !volume || hidden() }

  async function flush(t = now()) {
    const kind = want
    want = null
    if (!kind || quiet()) return
    if (t - last < COOLDOWN && RANK[kind] <= lastRank) return
    last = t
    lastRank = RANK[kind]
    const ctx = openAudio('ui')
    if (!ctx) return
    keep()
    if (!audioReady()) await Promise.race([wakeAudio(), new Promise((r) => setTimeout(r, LATE[kind]))])
    if (!audioReady() || now() - t > LATE[kind] || quiet()) return
    try { synth(ctx, kind, prefs().volume) } catch {}
  }

  // Pide un sonido. Solo si el usuario acaba de hacer algo (within, en ms): lo que cambia solo, al abrir o al sincronizar, no suena.
  function ask(kind, { within = 1000, wait = 0 } = {}) {
    if (quiet() || now() - gesture > within || (want && RANK[want] >= RANK[kind])) return false
    want = kind
    clearTimeout(timer)
    timer = setTimeout(() => flush(), wait)
    return true
  }

  return {
    ask,
    touch() { gesture = now() },
    // Al bajar el ratón, antes del clic: reanudar el audio tarda, y así el sonido llega a tiempo. Crearlo, no: ver press.
    warm() {
      if (quiet() || !audioContext()) return
      openAudio('ui')
      keep()
    },
    // Un clic del usuario. El audio se abre aquí, dentro del gesto.
    // late (ratón): crear el audio por primera vez detiene la página de 60 ms a más de 1 s, según el equipo. Se deja para después de pintar lo que
    // abre el clic; si aun así llega tarde (LATE), ese primer clic no suena. En táctil no: iOS solo lo desbloquea dentro del gesto.
    press(kind, wait = 0, late = false) {
      gesture = now()
      if (!kind || quiet()) return false
      if (late && !audioContext()) {
        const t = gesture + wait
        if (!want || RANK[kind] > RANK[want]) want = kind
        clearTimeout(timer)
        timer = setTimeout(() => afterPaint(() => flush(t)), wait)
        return true
      }
      openAudio('ui')
      keep()
      return ask(kind, { wait })
    },
    // Pestaña oculta o componente desmontado.
    stop() {
      want = null
      clearTimeout(timer)
      clearTimeout(rest)
      leaveAudio('ui')
    },
  }
}

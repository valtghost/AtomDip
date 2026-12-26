// Sonidos de Enfoque: motor con un AudioContext simulado, señal calculada de verdad (nivel, espectro y costura), textos, preferencia local y
// relación con los temporizadores. Los fundidos y los niveles se midieron además con OfflineAudioContext en el navegador (README).
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { audioContext, audioReady, closeAudio, leaveAudio, openAudio } from '../src/audio/context.js'
import { BEATS, createFocusEngine, FADE, gainOf, LEVEL, noiseLoop, seamless } from '../src/audio/focusSoundEngine.js'
import { blockEnded, cleanFocus, FOCUS_KEY, readFocus, saveFocus, TRACKS, trackOf } from '../src/audio/focusSounds.js'
import { idleAudio, onRing, playAlarm, stopAlarm, unlockAudio } from '../src/lib/alarm.js'
import { createLocal } from '../src/lib/cloud/local.js'
import { pauseRun, settle, startRun } from '../src/lib/timers.js'

// ---------- AudioContext simulado ----------

let made = []
let blocked = false // el navegador no deja sonar
class Param {
  constructor(v = 0) { this.value = v; this.calls = [] }
  setValueAtTime(v, t) { this.calls.push(['set', v, t]); this.value = v }
  linearRampToValueAtTime(v, t) { this.calls.push(['ramp', v, t]); this.value = v }
  exponentialRampToValueAtTime(v, t) { this.calls.push(['exp', v, t]) }
  setTargetAtTime(v, t) { this.calls.push(['target', v, t]) }
  cancelScheduledValues(t) { this.calls.push(['cancel', t]) }
}
class Node {
  constructor(ctx, kind) { Object.assign(this, { ctx, kind, to: [], gain: new Param(1), frequency: new Param(440), Q: new Param(1) }); ctx.nodes.push(this) }
  connect(n, out, input) { this.to.push([n, input]); return n }
  disconnect() { this.to = []; this.loose = true }
  start() { this.started = true }
  stop() { this.stopped = true }
}
class FakeContext {
  constructor() { Object.assign(this, { state: 'suspended', currentTime: 0, sampleRate: 8000, nodes: [], destination: { kind: 'destination' } }); made.push(this) }
  go(state) { if (this.state !== state) { this.state = state; this.onstatechange?.() } }
  async resume() { if (!blocked) this.go('running') }
  async suspend() { this.go('suspended') }
  async close() { this.go('closed') }
  createBuffer(n, length) { const data = Array.from({ length: n }, () => new Float32Array(length)); return { length, getChannelData: (i) => data[i] } }
  createGain() { return new Node(this, 'gain') }
  createOscillator() { return new Node(this, 'osc') }
  createBufferSource() { return new Node(this, 'buffer') }
  createBiquadFilter() { return new Node(this, 'filter') }
  createChannelMerger() { return new Node(this, 'merger') }
}
const settleAll = () => new Promise((r) => setImmediate(r))
const loops = (ctx) => ctx.nodes.filter((n) => n.kind === 'buffer' && n.loop)
const master = (ctx) => ctx.nodes.find((n) => n.kind === 'gain' && n.to.some(([x]) => x === ctx.destination))

beforeEach(() => { made = []; blocked = false; globalThis.AudioContext = FakeContext })
afterEach(() => { for (const u of ['focus', 'alarm', 'ring', 'otro']) leaveAudio(u); closeAudio(); delete globalThis.AudioContext })

// ---------- Motor ----------

test('no crea audio hasta que se pulsa reproducir, y sin Web Audio lo dice en vez de fallar', async () => {
  const e = createFocusEngine()
  e.setVolume(40); e.mute(true); e.mute(false); e.duck(true); e.duck(false); e.pause()
  assert.deepEqual([made.length, e.snapshot().status], [0, 'idle'])
  delete globalThis.AudioContext
  assert.equal(e.play('brown'), false)
  assert.equal(e.snapshot().status, 'unsupported')
  globalThis.AudioContext = FakeContext
  assert.equal(e.play('brown'), true)
  await settleAll()
  assert.deepEqual([made.length, made[0].state, e.snapshot().status], [1, 'running', 'playing'])
  e.dispose()
})

test('empieza desde cero con un fundido de 300 ms y al volumen elegido', async () => {
  const e = createFocusEngine()
  e.setVolume(50)
  e.play('pink')
  await settleAll()
  const [src] = loops(made[0])
  assert.ok(src.started)
  const voice = src.to[0][0]
  assert.deepEqual(voice.gain.calls[0], ['set', 0, 0])
  const [, from, t0] = voice.gain.calls.at(-2)
  const [kind, to, t1] = voice.gain.calls.at(-1)
  assert.deepEqual([kind, from, to], ['ramp', 0, LEVEL.pink])
  assert.ok(Math.abs(t1 - t0 - 0.3) < 1e-9 && FADE === 0.3)
  assert.equal(master(made[0]).gain.value, 0.25)
  assert.deepEqual([gainOf(0), gainOf(100)], [0, 1])
  e.dispose()
})

test('cambiar de pista funde las dos y suelta la anterior; la misma pista no se duplica', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const e = createFocusEngine()
  e.play('brown'); await settleAll()
  e.play('brown')
  assert.equal(loops(made[0]).length, 1)
  made[0].currentTime = 5
  e.play('white')
  const [a, b] = loops(made[0])
  assert.deepEqual([a.to[0][0].gain.value, b.to[0][0].gain.value, a.stopped, b.started], [0, LEVEL.white, undefined, true])
  t.mock.timers.tick(400)
  assert.deepEqual([a.stopped, a.loose, b.stopped], [true, true, undefined])
  assert.equal(e.snapshot().status, 'playing')
  e.dispose()
})

test('un cambio a mitad de un fundido parte del valor de ese momento, sin salto', async () => {
  const e = createFocusEngine()
  e.setVolume(100); e.play('beat40'); await settleAll()
  const g = master(made[0]).gain
  made[0].currentTime = 10
  e.mute(true) // de 1 a 0 entre 10,02 y 10,32
  made[0].currentTime = 10.15
  e.mute(false)
  const [cancel, join, end] = g.calls.slice(-3)
  assert.ok(cancel[0] === 'cancel' && Math.abs(cancel[1] - 10.17) < 1e-9)
  assert.ok(join[0] === 'ramp' && Math.abs(join[1] - 0.5) < 1e-6 && Math.abs(join[2] - 10.17) < 1e-9)
  assert.deepEqual(end.slice(0, 2), ['ramp', 1])
  e.dispose()
})

test('pausar: se apaga, se desconecta y solo entonces se suspende el audio; seguir a mitad lo evita', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const e = createFocusEngine()
  e.play('rain'); await settleAll()
  const lfos = made[0].nodes.filter((n) => n.kind === 'osc')
  assert.deepEqual([lfos.length, lfos.every((o) => o.started && o.frequency.value < 0.1)], [2, true])
  e.pause()
  assert.equal(e.snapshot().status, 'idle')
  t.mock.timers.tick(200)
  assert.deepEqual([made[0].state, lfos[0].stopped], ['running', undefined])
  e.play('rain')
  t.mock.timers.tick(2000)
  assert.deepEqual([made[0].state, lfos[0].stopped, e.snapshot().status], ['running', true, 'playing'])
  e.pause()
  t.mock.timers.tick(2000)
  assert.deepEqual([made[0].state, audioReady(), made[0].nodes.filter((n) => n.started && n.loop && !n.stopped).length], ['suspended', false, 0])
  e.dispose()
})

test('silencio rápido: sigue en marcha, se respeta al cambiar de pista y vuelve al volumen de antes', async () => {
  const e = createFocusEngine()
  e.setVolume(50); e.play('brown'); await settleAll()
  const g = master(made[0]).gain
  e.mute(true)
  assert.deepEqual([g.value, e.snapshot()], [0, { status: 'playing', muted: true }])
  e.play('pink')
  assert.equal(g.value, 0)
  e.mute(false)
  assert.equal(g.value, 0.25)
  e.mute(true); e.pause(); e.play('pink')
  assert.deepEqual([g.value, e.snapshot().muted], [0.25, false])
  e.dispose()
})

test('si el sistema lo interrumpe o el navegador pide un toque, se dice y otro toque sigue', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const e = createFocusEngine()
  const seen = []
  e.subscribe(() => seen.push(e.snapshot().status))
  e.play('brown'); await settleAll()
  made[0].go('interrupted')
  assert.equal(e.snapshot().status, 'interrupted')
  e.play('brown'); await settleAll()
  assert.deepEqual([e.snapshot().status, loops(made[0]).length], ['playing', 1])
  assert.deepEqual(seen, ['playing', 'interrupted', 'playing'])
  e.dispose()
  blocked = true
  e.play('brown'); await settleAll()
  t.mock.timers.tick(1000)
  assert.equal(e.snapshot().status, 'interrupted')
  e.dispose()
})

test('al volver a la pestaña intenta seguir, solo si estaba en marcha', async () => {
  const heard = new Map()
  globalThis.document = { hidden: false, addEventListener: (k, f) => heard.set(k, f), removeEventListener: (k) => heard.delete(k) }
  try {
    const e = createFocusEngine()
    e.play('brown'); await settleAll()
    made[0].go('interrupted')
    heard.get('visibilitychange')(); await settleAll()
    assert.equal(e.snapshot().status, 'playing')
    e.pause()
    assert.equal(heard.size, 0)
    e.dispose()
  } finally { delete globalThis.document }
})

test('soltar el motor: para todo, cierra el AudioContext y se puede volver a usar', async () => {
  const e = createFocusEngine()
  e.play('beat6'); await settleAll()
  e.dispose()
  assert.equal(made[0].state, 'closed')
  assert.ok(made[0].nodes.filter((n) => n.kind === 'osc').every((o) => o.stopped && o.loose))
  assert.deepEqual([audioContext(), e.snapshot().status], [null, 'idle'])
  e.dispose()
  e.play('beat6'); await settleAll()
  assert.deepEqual([made.length, e.snapshot().status], [2, 'playing'])
  e.dispose()
})

test('binaural: un seno por oído, a 40 y 6 Hz de diferencia', async () => {
  for (const [id, diff] of [['beat40', 40], ['beat6', 6]]) {
    const e = createFocusEngine()
    e.play(id); await settleAll()
    const ctx = made.at(-1)
    const [l, r] = ctx.nodes.filter((n) => n.kind === 'osc')
    assert.deepEqual([r.frequency.value - l.frequency.value, l.to[0][0].kind, l.to[0][1], r.to[0][1]], [diff, 'merger', 0, 1])
    e.dispose()
  }
})

// ---------- Contexto compartido ----------

test('un solo AudioContext: la alarma y el sonido no se apagan entre sí', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const e = createFocusEngine()
  unlockAudio(); e.play('brown'); await settleAll()
  assert.equal(made.length, 1)
  idleAudio()
  assert.equal(made[0].state, 'running')
  const rings = []
  const off = onRing((on) => { rings.push(on); e.duck(on) })
  assert.equal(await playAlarm(), true)
  assert.equal(master(made[0]).gain.value, 0.0625) // baja a la cuarta parte
  e.pause()
  t.mock.timers.tick(1000)
  assert.equal(made[0].state, 'running') // aún suena la alarma
  stopAlarm()
  t.mock.timers.tick(1000)
  assert.deepEqual([rings, made[0].state, master(made[0]).gain.value], [[true, false], 'suspended', 0.25])
  off()
  openAudio('otro')
  e.dispose()
  assert.notEqual(made[0].state, 'closed') // lo usa otro
})

// ---------- Señal ----------

const rng = () => { let s = 1; return () => { s = (s * 48271) % 2147483647; return s / 2147483647 } }
const power = (x) => x.reduce((s, v) => s + v * v, 0) / x.length
// Potencia media por Hz alrededor de una frecuencia, en dB (Goertzel sobre trozos con ventana).
function level(x, rate, hz) {
  const N = 2048
  let sum = 0
  for (let k = -4; k <= 4; k++) {
    const w = (2 * Math.PI * (hz * (1 + k * 0.03))) / rate
    for (let o = 0; o + N <= x.length; o += N) {
      let a = 0, b = 0
      for (let i = 0; i < N; i++) { const c = x[o + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)) + 2 * Math.cos(w) * a - b; b = a; a = c }
      sum += a * a + b * b - 2 * Math.cos(w) * a * b
    }
  }
  return 10 * Math.log10(sum)
}

test('espectro: el blanco es plano, el rosa baja 3 dB por octava y el marrón 6', () => {
  for (const [kind, slope] of [['white', 0], ['pink', -3.01], ['brown', -6.02]]) {
    const x = noiseLoop(kind, 48000, { seconds: 4, random: rng() })
    const got = (level(x, 48000, 4000) - level(x, 48000, 500)) / 3
    assert.ok(Math.abs(got - slope) < 0.5, `${kind}: ${got.toFixed(2)}`)
  }
})

test('nivel fijo, sin componente continua, y al volumen máximo ninguna pista recorta', () => {
  for (const kind of ['white', 'pink', 'brown']) {
    const x = noiseLoop(kind, 48000, { seconds: 4, random: rng() })
    assert.ok(Math.abs(Math.sqrt(power(x)) - 0.1) < 1e-4, kind)
    assert.ok(Math.abs(x.reduce((s, v) => s + v, 0) / x.length) < 1e-4, kind)
    assert.ok(x.reduce((m, v) => Math.max(m, Math.abs(v)), 0) * LEVEL[kind] < 0.6, kind)
  }
  for (const id of Object.keys(BEATS)) assert.ok(LEVEL[id] <= 0.1)
  assert.deepEqual(Object.keys(LEVEL), TRACKS.map((t) => t.id))
})

test('bucle sin costura: del final al principio no hay más salto que en cualquier otro punto', () => {
  const ramp = Float32Array.from({ length: 1100 }, (_, i) => i)
  const y = seamless(ramp, 1000)
  assert.deepEqual([y.length, y[0], y[999]], [1000, 1000, 999]) // la primera muestra es la que seguía a la última
  const x = noiseLoop('brown', 48000, { seconds: 2, random: rng() })
  let max = 0
  for (let i = 1; i < x.length; i++) max = Math.max(max, Math.abs(x[i] - x[i - 1]))
  assert.ok(Math.abs(x[0] - x.at(-1)) <= max)
})

// ---------- Textos y privacidad ----------

test('sin frecuencias ni promesas pseudocientíficas, y los binaurales avisan', () => {
  const en = JSON.parse(readFileSync(new URL('../src/lang/en.json', import.meta.url), 'utf8'))
  const root = new URL('../src/', import.meta.url)
  const code = ['audio/focusSounds.js', 'audio/focusSoundEngine.js', 'components/FocusSound.jsx', 'lib/useFocusSound.js'].map((f) => readFileSync(new URL(f, root), 'utf8')).join('\n')
  const shown = TRACKS.flatMap((t) => [t.name, t.text, en[t.name], en[t.text]])
  assert.ok(shown.every(Boolean))
  for (const text of [code, ...shown, ...Object.values(en), ...Object.keys(en)]) assert.doesNotMatch(text, /\b(?:432|528|963)\s?Hz|solfeg|vibracional|vibrational|sanaci[oó]n|\bchakra|\bADN\b|\bDNA\b/i)
  assert.doesNotMatch(code, /\b(?:432|528|963)\b|\.(?:mp3|wav|ogg)\b/i)
  for (const t of TRACKS.filter((x) => x.ears)) assert.equal(t.text, 'Requiere audífonos. Efecto moderado y variable según la persona')
  assert.deepEqual(TRACKS.filter((x) => x.ears).map((t) => t.id), Object.keys(BEATS))
})

test('preferencia: volumen inicial moderado, se guarda en este navegador y lo dañado no rompe', () => {
  const map = new Map()
  const store = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) }
  assert.deepEqual(readFocus(store), { track: 'brown', volume: 50, endPause: true })
  saveFocus({ track: 'rain', volume: 35, endPause: false }, store)
  assert.deepEqual(readFocus(store), { track: 'rain', volume: 35, endPause: false })
  assert.deepEqual(cleanFocus({ track: 'x', volume: 900 }), { track: 'brown', volume: 100, endPause: true })
  map.set(FOCUS_KEY, '{roto')
  assert.equal(readFocus(store).track, 'brown')
  assert.equal(trackOf('nada').id, 'brown')
  assert.doesNotThrow(() => saveFocus({}, { setItem() { throw new Error() } }))
  assert.equal(readFocus(null).volume, 50)
})

test('nadie más lo sabe: ni la nube, ni los respaldos, ni Socios, ni Dipas; al quitar una cuenta se borra', () => {
  const root = new URL('../src/', import.meta.url)
  const files = readdirSync(root, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => /\.jsx?$/.test(f))
  const users = files.filter((f) => /focusSound|FOCUS_KEY|atomdip:focus-sound|FocusSound/.test(readFileSync(new URL(f, root), 'utf8'))).sort()
  assert.deepEqual(users, ['App.jsx', 'audio/focusSounds.js', 'components/FocusSound.jsx', 'components/HabitTimer.jsx', 'components/TodayView.jsx', 'lib/cloud/local.js', 'lib/useFocusSound.js'])
  const map = new Map([[FOCUS_KEY, '{"track":"rain"}']])
  const store = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), key: (i) => [...map.keys()][i], get length() { return map.size } }
  const local = createLocal(store, () => {})
  assert.ok(!JSON.stringify(local.read()).includes('rain'))
  local.startOver('yo')
  assert.ok(map.has(FOCUS_KEY))
  local.forget('yo')
  assert.ok(!map.has(FOCUS_KEY))
})

// ---------- Temporizadores ----------

test('«Pausar al terminar el bloque»: solo cuando la última cuenta llega a cero', () => {
  const NOW = new Date(2026, 11, 21, 10).getTime()
  const day = '2026-12-21'
  const at = (runs, t, exists = () => true) => settle(runs, exists, t).runs
  const one = { a: startRun(undefined, 60, day, NOW) }
  assert.equal(blockEnded({}, one), false) // iniciar
  assert.equal(blockEnded(one, { a: pauseRun(one.a, NOW + 1000) }), false) // pausar
  assert.equal(blockEnded(one, {}), false) // reiniciar, cancelar o borrar
  assert.equal(blockEnded(one, at(one, NOW + 60_000)), true)
  assert.equal(blockEnded(one, at(one, NOW + 999_000)), true) // el equipo estaba suspendido
  assert.equal(blockEnded(one, at(one, NOW + 60_000, () => false)), false) // el hábito ya no existe
  const done = at(one, NOW + 60_000)
  assert.equal(blockEnded(done, { a: { ...done.a, ack: true } }), false) // cerrar el aviso no vuelve a pausar
  assert.equal(blockEnded({}, done), false) // al recargar
  const two = { ...one, b: startRun(undefined, 90, day, NOW) }
  const first = at(two, NOW + 60_000)
  assert.equal(blockEnded(two, first), false) // aún queda otra
  assert.equal(blockEnded(first, at(first, NOW + 90_000)), true)
  const paused = { ...one, b: pauseRun(two.b, NOW + 1000) }
  assert.equal(blockEnded(paused, at(paused, NOW + 60_000)), true) // una en pausa no cuenta
})

// Detonantes y pausa de 2 minutos: textos, sugerencia, cuenta con marcas de tiempo, frases, interruptor, privacidad y «Empezar de 0».
import test, { after, afterEach, before } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { markOf, MARKS_KEY, MAX_MARKS, setMark } from '../src/awareness/marks.js'
import { FOOD_LINE, NOTICE, PAUSE_MS, pauseLeft, suggestsPause, TRIGGER_IDS, triggerOf, TRIGGERS } from '../src/awareness/triggers.js'
import { createLocal } from '../src/lib/cloud/local.js'
import { defaultFinance, validateFinance } from '../src/lib/finance.js'
import { defaultFood, saveItem } from '../src/lib/food.js'
import { changeLook, dailyOn, defaultLook } from '../src/lib/look.js'
import { shiftDay } from '../src/lib/periods.js'
import { DAILY_KEY, entryOf, nextDaily, openDaily, readDaily, saveDaily, triggerToday } from '../src/lib/wisdom.js'
import { THEMES, WISDOM } from '../src/lib/wisdomBank.js'

const TODAY = '2026-12-24'
function memory(o = {}) {
  const map = new Map(Object.entries(o))
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), key: (i) => [...map.keys()][i], get length() { return map.size } }
}
let vite
before(async () => { vite = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } }) })
after(() => vite.close())
afterEach(() => { delete globalThis.localStorage })
const load = async (path, name = 'default') => (await vite.ssrLoadModule(path))[name]

test('detonantes: los cinco, con pregunta, sugerencia y temas que existen en el banco', () => {
  assert.deepEqual(TRIGGER_IDS, ['deseo_impulso', 'ira_friccion', 'miedo_evasion', 'orgullo_rigidez', 'neutralidad_razon'])
  for (const t of TRIGGERS) {
    assert.match(t.question, /^¿.+\?$/, t.id)
    assert.ok(t.label && t.actionHint && t.tags.length, t.id)
    for (const x of t.tags) assert.ok(THEMES[x]?.length >= 8, x)
  }
  for (const id of Object.values(THEMES).flat()) assert.ok(entryOf(id), id)
})

test('tono: sin cifras, escalas, espiritualidad, diagnóstico ni culpa; el aviso está, y con la comida no se cuestiona nada', () => {
  const en = JSON.parse(readFileSync(new URL('../src/lang/en.json', import.meta.url), 'utf8'))
  const texts = [...TRIGGERS.flatMap((t) => [t.label, t.question, t.actionHint]), FOOD_LINE]
  for (const t of [...texts, ...texts.map((x) => en[x])]) assert.doesNotMatch(t, /\d|hawkins|maslow|vibra|frecuencia|energía|espirit|manifest|universo|abundancia|nivel de con|trastorno|ansiedad|adicci|culpa|deberías|fallaste|spirit|guilt|should have|disorder|addict/i)
  assert.equal(NOTICE, 'Marco reflexivo de apoyo (no clínico ni numérico)')
  assert.doesNotMatch(FOOD_LINE, /\?|menos|evita|calor/i)
})

test('pausa: la sugiere solo un gasto nuevo por impulso', () => {
  for (const trigger of ['', ...TRIGGER_IDS]) assert.equal(suggestsPause({ trigger, kind: 'expense' }), trigger === 'deseo_impulso', trigger)
  assert.ok(!suggestsPause({ trigger: 'deseo_impulso', kind: 'expense', editing: true }))
  assert.ok(!suggestsPause({ trigger: 'deseo_impulso', kind: 'extra' }))
})

test('pausa: 2 minutos por la hora, aunque la pestaña estuviera oculta o el reloj se moviera', () => {
  assert.equal(PAUSE_MS, 120000)
  assert.deepEqual([0, 1000, 119999, 120000, 3600000, -5000].map((ms) => pauseLeft(1e12, 1e12 + ms)), [120000, 119000, 1, 0, 0, 120000])
})

const fin = (expenses = []) => validateFinance({ ...defaultFinance(), currency: 'PEN', currencySet: true, expenses }, TODAY)
const spend = { id: 'a', amount: 100, date: TODAY, createdAt: 1, block: 'wants' }
const modal = async (item, kind = 'expense') => renderToStaticMarkup(createElement(await load('/src/components/finance/MovementModal.jsx'), { kind, item, defaultDate: TODAY, finance: fin(item ? [item] : []), onSave() {}, onDelete() {}, onClose() {} }))

test('Finanzas: opcional y plegado en los gastos, no en los ingresos; al editar recuerda lo anotado, sin pausa', async () => {
  assert.match(await modal(), /¿Qué hay detrás\? \(opcional\)/)
  assert.doesNotMatch(await modal(), /<details open/)
  assert.doesNotMatch(await modal(undefined, 'extra'), /¿Qué hay detrás/)
  globalThis.localStorage = memory()
  setMark('expense', 'a', 'deseo_impulso', ['a'])
  const html = await modal(spend)
  assert.match(html, /<details open.*Detonante: Deseo o impulso.*aria-pressed="true"[^>]*>Deseo o impulso.*Marco reflexivo de apoyo/s)
  assert.doesNotMatch(html, /pausa de 2 minutos/)
})

test('pausa: la oferta se puede omitir y el formulario conserva su botón; la cuenta es accesible y confirma solo al final', async () => {
  const offer = renderToStaticMarkup(createElement(await load('/src/components/finance/ImpulsePause.jsx', 'PauseOffer'), {}))
  assert.match(offer, /role="status".*pausa de 2 minutos.*Empezar la pausa.*Omitir/s)
  const code = readFileSync(new URL('../src/components/finance/ImpulsePause.jsx', import.meta.url), 'utf8')
  assert.match(code, /role="timer"/)
  assert.match(code, /\{done && <button[^\n]*onConfirm/)
  assert.doesNotMatch(code, /fetch|useDipas|propose/, 'local, sin IA')
  // Guardar nunca depende de la pausa.
  const form = readFileSync(new URL('../src/components/finance/MovementModal.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(form.slice(form.indexOf('const submit'), form.indexOf('const clear')), /pause/)
})

test('Alimentación: opcional, con el aviso y sin preguntas', async () => {
  const code = readFileSync(new URL('../src/components/food/ItemModal.jsx', import.meta.url), 'utf8')
  assert.match(code, /<AwarenessPicker food /)
  const Picker = await load('/src/components/AwarenessPicker.jsx')
  const food = renderToStaticMarkup(createElement(Picker, { food: true, value: 'deseo_impulso', onChange() {} }))
  assert.ok(food.includes(FOOD_LINE) && food.includes(NOTICE) && !food.includes(triggerOf('deseo_impulso').question))
  assert.doesNotMatch(food, /pausa/)
  // El id que se anota es el del insumo recién guardado.
  let f = saveItem(defaultFood(), TODAY, { name: 'Pan', kcal: 100 }, TODAY, 1)
  f = saveItem(f, TODAY, { name: 'Queso', kcal: 90 }, TODAY, 2)
  assert.equal(f.days[TODAY].items.at(-1).name, 'Queso')
})

test('interruptor: activado de inicio; apagado, no salen modos, detonantes ni frase', async () => {
  assert.ok(dailyOn(defaultLook()))
  const Picker = await load('/src/components/AwarenessPicker.jsx')
  assert.match(renderToStaticMarkup(createElement(Picker, { value: '', onChange() {} })), /¿Qué hay detrás/)
  const code = readFileSync(new URL('../src/components/AwarenessPicker.jsx', import.meta.url), 'utf8')
  assert.match(code, /const on = dailyOn\(useLook\(\)\)[\s\S]*if \(!on\) return null/)
  assert.ok(!dailyOn(changeLook(defaultLook(), { daily: false }, 1)))
})

const at = (day, slot = 'morning', signals = []) => ({ day, slot, signals: () => signals })
test('frases: el detonante de hoy manda, da su motivo y caduca al día siguiente; ninguna suena a reproche', () => {
  for (const id of TRIGGER_IDS) {
    let s = { ...readDaily(memory()), trigger: { id, day: TODAY } }
    const { tags } = triggerOf(id)
    for (let i = 0; i < 6; i++) {
      s = nextDaily(s, at(TODAY, 'night', ['over', 'streak']))
      assert.ok(entryOf(s.pick.id).themes.some((t) => tags.includes(t)) && s.pick.why === 'trigger', `${id} ${s.pick.id}`)
    }
    for (let i = 0; i < 200; i++) { s = nextDaily(s, at(TODAY)); assert.ok(!entryOf(s.pick.id).avoid.includes(id), `${id} ${s.pick.id}`) }
    assert.equal(triggerToday(s, shiftDay(TODAY, 1)), '')
    assert.equal(openDaily(s, at(shiftDay(TODAY, 1))).trigger, null, 'ni siquiera queda guardado')
  }
  const plain = openDaily(readDaily(memory()), at(TODAY))
  const set = openDaily({ ...plain, trigger: { id: 'miedo_evasion', day: TODAY } }, at(TODAY))
  assert.notEqual(set.pick.id, plain.pick.id)
  assert.equal(openDaily(set, at(TODAY)), set, 'elegido, queda fijo')
  for (const w of WISDOM) assert.ok(!w.themes.some((t) => TRIGGERS.some((x) => x.tags.includes(t) && w.avoid.includes(x.id))), w.id)
})

test('notas: se guardan aparte, se corrigen, se quitan y sueltan lo eliminado; lo roto empieza limpio', () => {
  const store = memory()
  setMark('expense', 'a', 'ira_friccion', ['a'], store)
  setMark('food', 'a', 'miedo_evasion', ['a'], store)
  assert.deepEqual([markOf('expense', 'a', store), markOf('food', 'a', store), markOf('expense', undefined, store)], ['ira_friccion', 'miedo_evasion', ''])
  setMark('expense', 'b', 'orgullo_rigidez', ['b'], store) // «a» ya no existe
  assert.deepEqual([markOf('expense', 'a', store), markOf('food', 'a', store)], ['', 'miedo_evasion'])
  setMark('expense', 'b', '', ['b'], store)
  setMark('food', 'a', '', [], store)
  assert.ok(!store.map.has(MARKS_KEY))
  const ids = Array.from({ length: MAX_MARKS + 5 }, (_, i) => `x${i}`)
  for (const id of ids) setMark('expense', id, 'ira_friccion', ids, store)
  assert.deepEqual([markOf('expense', 'x0', store), markOf('expense', ids.at(-1), store)], ['', 'ira_friccion'])
  for (const bad of ['{roto', '[]', 'null', '{"expense:a":"otro","z:a":"ira_friccion"}']) assert.equal(markOf('expense', 'a', memory({ [MARKS_KEY]: bad })), '')
  assert.doesNotThrow(() => setMark('food', 'a', 'ira_friccion', [], { getItem: () => null, setItem() { throw new Error() }, removeItem() {} }))
})

test('«Empezar de 0» y quitar una cuenta borran modo, detonante de hoy y notas, y avisan a la pantalla ya borrado', () => {
  for (const act of ['startOver', 'forget']) {
    const store = memory()
    saveDaily({ ...readDaily(store), mode: 'reactivo_tenso', trigger: { id: 'ira_friccion', day: TODAY } }, store)
    setMark('expense', 'a', 'deseo_impulso', ['a'], store)
    const seen = []
    createLocal(store, () => seen.push(store.map.has(DAILY_KEY) || store.map.has(MARKS_KEY)))[act]('yo')
    assert.deepEqual([store.map.has(DAILY_KEY), store.map.has(MARKS_KEY)], [false, false], act)
    if (act === 'startOver') assert.equal(seen.at(-1), false)
    assert.deepEqual([readDaily(store).mode, readDaily(store).trigger], ['auto', null])
  }
})

test('privacidad: ni en el documento que se sube y respalda, ni en Socios, ni en Dipas', () => {
  const store = memory()
  saveDaily({ ...readDaily(store), mode: 'reactivo_tenso', trigger: { id: 'ira_friccion', day: TODAY } }, store)
  setMark('expense', 'a', 'deseo_impulso', ['a'], store)
  assert.doesNotMatch(JSON.stringify(createLocal(store, () => {}).read()), new RegExp([...TRIGGER_IDS, 'reactivo_tenso', 'awareness'].join('|')))
  const root = new URL('../src/', import.meta.url)
  const users = readdirSync(root, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => /\.jsx?$/.test(f) && !f.startsWith('awareness/'))
    .filter((f) => /awareness\/|MARKS_KEY|atomdip:awareness/.test(readFileSync(new URL(f, root), 'utf8'))).sort()
  assert.deepEqual(users, ['components/AwarenessPicker.jsx', 'components/finance/ImpulsePause.jsx', 'components/finance/MovementModal.jsx', 'components/food/ItemModal.jsx', 'lib/cloud/local.js', 'lib/wisdom.js', 'lib/wisdomBank.js'])
})

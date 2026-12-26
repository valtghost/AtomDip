// Modos y sabiduría diaria de «Hoy»: integridad del banco, elección por contexto, señales, formato «— Autor» e interruptor. Y la esfera de Dipas.
import test, { after, afterEach, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildDoc, changedSections, baseOf, checkedRow, parseRow } from '../src/lib/cloud/document.js'
import { shiftDay } from '../src/lib/periods.js'
import { changeLook, dailyOn, defaultLook, mergeLook, sameLook, validateLook } from '../src/lib/look.js'
import { startOver } from '../src/lib/reset.js'
import { createLocal } from '../src/lib/cloud/local.js'
import { defaultDebts } from '../src/lib/debts.js'
import { defaultFinance, validateFinance } from '../src/lib/finance.js'
import { defaultFood, validateFood } from '../src/lib/food.js'
import { defaultGoals } from '../src/lib/goals.js'
import { defaultInvestments } from '../src/lib/investments.js'
import { SIGNALS, signalsOf } from '../src/lib/signals.js'
import { cardOf, DAILY_KEY, entryOf, MODE_IDS, MODES, nextDaily, openDaily, pickWisdom, readDaily, recentOf, saveDaily, slotOf, WHY } from '../src/lib/wisdom.js'
import { TRIGGER_IDS } from '../src/awareness/triggers.js'
import { WISDOM, WISDOM_CATEGORIES, WISDOM_KINDS } from '../src/lib/wisdomBank.js'

const TODAY = '2026-12-24'
const memory = (o = {}) => { const m = new Map(Object.entries(o)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } }
let vite
before(async () => { vite = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } }) })
after(() => vite.close())
afterEach(() => { delete globalThis.localStorage })

test('banco: amplio (de 140 a 190 entradas), sin repetidas, con las cuatro categorías y los dos idiomas', () => {
  assert.ok(WISDOM.length >= 140 && WISDOM.length <= 190, String(WISDOM.length))
  assert.equal(new Set(WISDOM.map((w) => w.id)).size, WISDOM.length)
  assert.equal(new Set(WISDOM.map((w) => w.es.text)).size, WISDOM.length)
  for (const c of WISDOM_CATEGORIES) assert.ok(WISDOM.filter((w) => w.cat === c).length >= 8, c)
  for (const w of WISDOM) {
    assert.ok(WISDOM_KINDS.includes(w.kind) && WISDOM_CATEGORIES.includes(w.cat), w.id)
    for (const l of ['es', 'en']) {
      for (const k of ['text', 'by', 'ref']) assert.ok(typeof w[l][k] === 'string' && w[l][k].trim() === w[l][k] && w[l][k], `${w.id} ${l}.${k}`)
      assert.ok(w[l].text.length <= 240 && (w[l].act || '').length <= 140, `${w.id}: es una tarjeta breve`)
      assert.doesNotMatch(w[l].by, /^[-—–]/, w.id)
    }
    assert.equal(!!w.es.act, !!w.en.act, w.id)
  }
  const authors = WISDOM.map((w) => w.es.by).join('|')
  for (const a of ['Sócrates', 'Marco Aurelio', 'Epicteto', 'Séneca', 'Dhammapada', 'Proverbios', 'Nietzsche', 'Camus', 'Dostoyevski', 'Tolstói', 'Frankl', 'Cervantes', 'Gracián', 'Montaigne', 'Franklin', 'George Eliot']) assert.ok(authors.includes(a), a)
})

test('integridad: una cita lleva obra, traducción y enlace; una paráfrasis lo dice; un principio no tiene autor', () => {
  for (const w of WISDOM) {
    if (w.kind === 'quote') {
      assert.match(w.url, /^https:\/\/(?:www\.gutenberg\.org|(?:en|es)\.wikisource\.org|api\.getbible\.net)\//, w.id)
      assert.match(w.es.ref, /Reina-Valera, 1909$|traducción propia de(?:l original inglés$| la versión inglesa de)|texto original en español$/, w.id)
      assert.match(w.en.ref, /translated by|King James Version$|original English text$|our own translation of the Spanish original$/, w.id)
      assert.doesNotMatch(w.es.by, /paráfrasis/)
      assert.doesNotMatch(`${w.es.by}`, /Camus|Frankl\b|Buda/, 'con derechos vigentes o de atribución dudosa: nunca como cita suya')
    } else if (w.kind === 'idea') {
      assert.match(w.es.by, /\(paráfrasis\)$/, w.id)
      assert.match(w.en.by, /\(paraphrase\)$/, w.id)
    } else assert.match(w.es.by, /^(?:Principio de neurociencia|Psicología del hábito|Neurociencia \/ Hábitos|Nutrición deportiva)$/, w.id)
  }
  const five = WISDOM.find((w) => w.id === 'mind-five-seconds')
  assert.match(five.es.text, /No es magia ni neurociencia probada/)
})

test('versículos: la referencia exacta va como autor en los dos idiomas, y solo se usan versiones de dominio público', () => {
  const verses = WISDOM.filter((w) => w.verse)
  assert.ok(verses.length >= 35 && verses.length < WISDOM.length / 3)
  for (const w of verses) {
    const [es, en] = [w.es.by, w.en.by].map((by) => by.match(/^((?:\d )?\p{L}+) (\d+:\d+)$/u))
    assert.ok(es && en && es[2] === en[2], w.id)
    assert.deepEqual([w.es.ref, w.en.ref], [`${w.es.by}; Reina-Valera, 1909`, `${w.en.by}; King James Version`])
    assert.ok(w.url.endsWith(`/${es[2].split(':')[0]}.json`), w.id)
  }
  assert.equal(cardOf(entryOf('proverbs-diligent'), 'es').source, '— Proverbios 21:5')
  for (const w of WISDOM) {
    assert.equal(!!w.verse, /getbible/.test(w.url || ''), w.id)
    assert.doesNotMatch(`${w.es.ref} ${w.en.ref}`, /1960|1977|1995|NVI|NIV|ESV|Nueva Versión/i, w.id)
  }
})

test('versículos apagados: no sale ninguno, y el que estaba a la vista se cambia; encenderlos no mueve la frase', () => {
  const off = (day, slot) => ({ day, slot, signals: () => [], verses: false })
  let s = readDaily(memory())
  for (let i = 0; i < 200; i++) { s = nextDaily(s, off(shiftDay(TODAY, i), ['morning', 'afternoon', 'night'][i % 3])); assert.ok(!entryOf(s.pick.id).verse, s.pick.id) }
  const on = { ...off(TODAY, 'night'), verses: true }
  let fixed = readDaily(memory())
  while (!entryOf(fixed.pick?.id)?.verse) fixed = nextDaily(fixed, on)
  assert.equal(openDaily(fixed, on), fixed)
  const changed = openDaily(fixed, off(TODAY, 'night'))
  assert.ok(!entryOf(changed.pick.id).verse)
  assert.equal(openDaily(changed, on), changed)
})

test('formato: comillas solo en las citas, y la fuente siempre como «— Autor»', () => {
  for (const w of WISDOM) for (const l of ['es', 'en']) {
    const c = cardOf(w, l)
    assert.match(c.source, /^— \S/, w.id)
    assert.equal(/^[«“].*[»”]$/s.test(c.text), w.kind === 'quote', w.id)
  }
  assert.equal(cardOf(WISDOM.find((w) => w.id === 'aurelius-be'), 'es').source, '— Marco Aurelio')
})

const LABELS = [...MODE_IDS.slice(1), ...SIGNALS, 'morning', 'afternoon', 'night']
test('etiquetas: cada entrada tiene al menos un modo, solo valen las conocidas y hay variedad para cada una', () => {
  for (const w of WISDOM) {
    assert.ok(w.tags.some((t) => MODE_IDS.includes(t)), w.id)
    assert.equal(new Set(w.tags).size, w.tags.length, w.id)
    for (const t of [...w.tags, ...w.avoid, ...(w.needs || [])]) assert.ok(LABELS.includes(t) || (w.avoid.includes(t) && TRIGGER_IDS.includes(t)), `${w.id}: ${t}`)
    assert.ok(!w.avoid.some((t) => w.tags.includes(t)), w.id)
  }
  for (const t of LABELS) assert.ok(WISDOM.filter((w) => w.tags.includes(t)).length >= (MODE_IDS.includes(t) ? 25 : 6), t)
  for (const t of LABELS) assert.ok(WHY[t], t)
})

test('modos: cuatro más el automático, que es el de inicio', () => {
  assert.deepEqual(MODES.map(([id]) => id), MODE_IDS)
  assert.equal(readDaily(memory()).mode, 'auto')
})

const at = (day, slot, signals = []) => ({ day, slot, signals: () => signals })
test('elección: sin datos funciona, con los mismos da lo mismo y solo cambia con la fecha, la franja o el modo', () => {
  const blank = readDaily(memory())
  const a = openDaily(blank, at(TODAY, 'morning'))
  assert.ok(entryOf(a.pick.id))
  assert.deepEqual(openDaily(blank, at(TODAY, 'morning')), a)
  // Ya fijada, ni las señales la mueven ni se vuelven a calcular.
  assert.equal(openDaily(a, { day: TODAY, slot: 'morning', signals: () => assert.fail('no se recalcula') }), a)
  for (const next of [openDaily(a, at(TODAY, 'night')), openDaily(a, at(shiftDay(TODAY, 1), 'morning')), openDaily({ ...a, mode: 'reactivo_tenso' }, at(TODAY, 'morning')), nextDaily(a, at(TODAY, 'morning'))]) assert.notEqual(next.pick.id, a.pick.id)
  const hour = (h) => slotOf(new Date(2026, 11, 24, h))
  assert.deepEqual([4, 5, 11, 12, 18, 19].map(hour), ['night', 'morning', 'morning', 'afternoon', 'afternoon', 'night'])
})

test('contexto: el modo y las señales deciden, y el motivo es una etiqueta de la propia entrada', () => {
  const run = (mode, signals, n = 8) => { let s = { ...readDaily(memory()), mode }; return Array.from({ length: n }, (_, i) => { s = openDaily(s, at(shiftDay(TODAY, i), 'afternoon', signals)); return s.pick }) }
  for (const mode of MODE_IDS.slice(1)) for (const p of run(mode, [])) assert.ok(entryOf(p.id).tags.includes(mode) && p.why === mode, `${mode} ${p.id}`)
  for (const s of SIGNALS) for (const p of run('auto', [s], 5)) assert.ok(entryOf(p.id).tags.includes(s) && p.why === s, `${s} ${p.id}`)
  for (const p of run('reactivo_tenso', ['streak', 'over', 'base'], 20)) if (p.why) assert.ok(entryOf(p.id).tags.includes(p.why))
  assert.ok(new Set(run('auto', ['streak', 'onplan', 'base'], 12).map((p) => p.why)).size > 1, 'la señal principal rota')
})

test('sin reproches: lo que sonaría a culpa no sale con esa señal, y la nota de proteína solo con meta', () => {
  const seenWith = (signals) => { let s = readDaily(memory()); const ids = new Set(); for (let i = 0; i < 260; i++) { s = nextDaily(s, at(shiftDay(TODAY, i), 'night', signals)); ids.add(s.pick.id) } return ids }
  const over = seenWith(['over', 'restart'])
  for (const id of ['proverbs-treasure', 'proverbs-diligent', 'proverbs-borrower', 'proverbs-ant', 'seneca-craves']) assert.ok(!over.has(id), id)
  assert.ok(!seenWith([]).has('mind-protein') && seenWith(['proteinLeft']).has('mind-protein'))
  assert.ok(!seenWith(['proteinMet']).has('seneca-craves'))
  for (const t of Object.values(WHY)) assert.doesNotMatch(t, /\d|caloría|deb[eí]|fall|exced|gast|compr/i)
})

test('sin repetir: nada vuelve hasta pasar medio banco, ni al cambiar de modo o pedir otra', () => {
  let s = readDaily(memory())
  const ids = []
  for (let i = 0; i < 200; i++) {
    s = nextDaily({ ...s, mode: MODE_IDS[i % 5] }, at(shiftDay(TODAY, i >> 2), ['morning', 'afternoon', 'night'][i % 3], i % 2 ? ['streak'] : ['base', 'onplan']))
    assert.ok(!ids.slice(-(recentOf() - 1)).includes(s.pick.id), `${i} ${s.pick.id}`)
    ids.push(s.pick.id)
  }
  assert.equal(s.seen.length, recentOf())
  const tiny = WISDOM.slice(0, 3)
  assert.ok(pickWisdom({ day: TODAY, slot: 'night', seen: tiny.map((w) => w.id) }, tiny).id)
})

test('guardado: la frase, el modo y lo leído se conservan; lo antiguo se entiende y lo roto empieza limpio', () => {
  const store = memory()
  const s = { ...openDaily({ ...readDaily(store), mode: 'enfocado_operativo', trigger: { id: 'ira_friccion', day: TODAY } }, at(TODAY, 'night', ['streak'])), read: TODAY }
  saveDaily(s, store)
  assert.deepEqual(readDaily(store), s)
  assert.deepEqual(readDaily(memory({ [DAILY_KEY]: JSON.stringify({ day: TODAY, skip: 2, read: true }) })), { mode: 'auto', trigger: null, read: TODAY, pick: null, seen: [] })
  for (const bad of ['{roto', 'null', '[]', JSON.stringify({ mode: 'x', trigger: { id: 'x', day: TODAY }, read: 3, pick: { key: 'a', id: 'no' }, seen: ['no', 4] })]) assert.deepEqual(readDaily(memory({ [DAILY_KEY]: bad })), { mode: 'auto', trigger: null, read: '', pick: null, seen: [] })
  // Los modos de antes pasan a los nuevos; «Calma» no se convierte en decir que estabas tenso.
  for (const [old, now] of [['auto', 'auto'], ['calm', 'reflexivo_revision'], ['clarity', 'reflexivo_revision'], ['focus', 'enfocado_operativo'], ['discipline', 'enfocado_operativo'], ['constructor', 'auto']]) assert.equal(readDaily(memory({ [DAILY_KEY]: JSON.stringify({ mode: old }) })).mode, now, old)
})

// ---------- Señales ----------

const DAY = '2026-12-24'
const move = (id, block, amount, date = '2026-12-10') => ({ id, amount, date, createdAt: 1, block })
const base = (over = {}) => ({
  metrics: { streak: 0, best: 0 }, period: { month: '2026-12', start: '2026-12-01', end: '2026-12-31' },
  finance: validateFinance({ ...defaultFinance(), currency: 'PEN', currencySet: true, ...over.money }, DAY), investments: defaultInvestments(), debts: defaultDebts(), goals: defaultGoals(), food: over.food || defaultFood(), day: over.day || '', ...(over.metrics ? { metrics: over.metrics } : {}),
})
const income = [{ id: 'i1', amount: 100000, date: '2026-12-01', createdAt: 1, description: 'Sueldo' }]
const fixedRule = (id, name, amount, x = {}) => ({ id, name, amount, day: 5, active: true, startDate: '2026-01-01', lastProcessed: DAY, createdAt: 1, ...x })
const PAY = fixedRule('i1', 'Sueldo', 300000)
test('señales: sin datos no hay ninguna; finanzas, pirámide y racha dan la suya', () => {
  const on = (x, slot = 'night') => signalsOf(base(x), DAY, slot)
  assert.deepEqual(on(), [])
  assert.deepEqual(on({ money: { extras: income, expenses: [move('e1', 'wants', 40000)] } }), ['over'])
  assert.deepEqual(on({ money: { extras: income, expenses: [move('e1', 'needs', 20000)] } }), ['onplan'])
  const rule = { fixedIncomes: [PAY] }
  const funded = (amount) => on({ money: { ...rule, ...(amount ? { pyramid: { opening: { amount, date: '2026-12-02' } } } : {}) } })
  assert.ok(funded(0).includes('base') && funded(9e7).includes('baseDone'))
  assert.deepEqual(on({ metrics: { streak: 7, best: 7 } }), ['streak'])
  assert.deepEqual(on({ metrics: { streak: 0, best: 5 } }), ['restart'])
  assert.deepEqual(on({ metrics: { streak: 3, best: 9 } }), [])
})

test('señales: «Empezar de 0» descarta lo anterior al corte', () => {
  const day = '2026-12-22'
  assert.deepEqual(signalsOf(base({ day, metrics: { streak: 30, best: 30 } }), DAY, 'night'), [])
  assert.deepEqual(signalsOf(base({ day: DAY, metrics: { streak: 0, best: 30 } }), DAY, 'night'), [])
  assert.deepEqual(signalsOf(base({ day, money: { extras: income, expenses: [move('e1', 'wants', 40000)] } }), DAY, 'night'), [])
})

test('señales de proteína: solo con meta; nunca en solo registro ni con menores, y nunca por calorías', () => {
  const food = (b, protein, kcal = 300) => validateFood({ base: { goal: 'keep', weight: 70, activity: 'light', at: 1, ...b }, days: { [DAY]: { items: [{ id: 'a', name: 'Pollo', kcal, protein, carbs: 0, fat: 0, at: 1 }], at: 1 } } })
  const of = (f, slot = 'afternoon') => signalsOf(base({ food: f }), DAY, slot)
  assert.deepEqual(of(food({}, 10)), ['proteinLeft'])
  assert.deepEqual(of(food({}, 10), 'morning'), [])
  assert.deepEqual(of(food({}, 200)), ['proteinMet'])
  assert.deepEqual(of(food({}, 200, 4900)), ['proteinMet'])
  for (const b of [{ plain: true }, { age: 15 }]) for (const g of [10, 200]) assert.deepEqual(of(food(b, g)), [])
})

test('privacidad: modo, señales e historial no salen de este navegador', () => {
  const doc = JSON.stringify(checkedRow(buildDoc({})))
  assert.doesNotMatch(doc, /"mode":|"seen":|"pick":/)
  for (const f of ['cloud/document.js', 'cloud/engine.js', 'social/card.js', 'dipas/useDipas.js', 'dipas/turns.js', 'dipas/prompt.js', 'useStore.js', 'dipas/tools.js', 'dipas/spending.js', 'dipas/monthly.js']) {
    let code = ''
    try { code = readFileSync(new URL(`../src/lib/${f}`, import.meta.url), 'utf8') } catch { continue }
    assert.doesNotMatch(code, /wisdom\.js|signals\.js|atomdip:daily|awareness/, f)
  }
})

test('interruptor: activado de inicio, gana lo último, viaja con la cuenta y sobrevive a «Empezar de 0»', () => {
  const base = defaultLook()
  assert.ok(dailyOn(base) && !('daily' in base))
  const off = changeLook(base, { daily: false }, 100)
  assert.deepEqual([dailyOn(off), off.at, off.baseAt], [false, 0, 0])
  const on = changeLook(off, { daily: true }, 50) // reloj atrasado: la última elección sigue siendo posterior
  assert.ok(dailyOn(on) && on.daily.at > off.daily.at)
  for (const [a, b] of [[off, on], [on, off]]) assert.equal(dailyOn(mergeLook(a, b)), true)
  assert.equal(dailyOn(mergeLook(base, off)), false)
  assert.ok(!sameLook(base, off) && sameLook(off, validateLook(JSON.parse(JSON.stringify(off)))))
  assert.equal(dailyOn(changeLook(off, { themeId: 'synthwave' }, 200)), false)
  const doc = buildDoc({ look: off })
  assert.equal(dailyOn(parseRow(checkedRow(doc)).look), false)
  assert.deepEqual(changedSections(doc, baseOf(buildDoc({}))), ['look'])
  assert.equal(dailyOn(startOver(doc, { today: TODAY }).look), false)
})

test('Hoy y Ajustes: la tarjeta se pinta con su fuente, y el mismo interruptor está en los dos sitios', async () => {
  // El HTML del servidor usa la apariencia inicial (activada).
  const { default: DailyCardBody } = await vite.ssrLoadModule('/src/components/DailyCardBody.jsx')
  const html = renderToStaticMarkup(createElement(DailyCardBody, { today: TODAY, data: base() }))
  const source = html.match(/<figcaption[^>]*>([^<]+)</)[1]
  assert.match(source, /^— \S/)
  assert.ok(WISDOM.some((w) => cardOf(w, 'es').source === source))
  assert.equal(html.match(/type="radio"/g).length, MODE_IDS.length)
  assert.match(html, /checked="" value="auto"|value="auto" checked=""/)
  assert.match(html, /Ver otra.*Marcar como leída/s)
  // Compacta: el modo, el detonante y los versículos empiezan plegados.
  const id = html.match(/aria-expanded="false" aria-controls="([^"]+)"/)[1]
  assert.ok(html.split(`<div id="${id}" hidden=""`)[1].includes('type="radio"'))
  assert.match(html, /role="switch" aria-checked="true" aria-label="Versículos bíblicos"/)
  // Mientras se descarga, un hueco del mismo alto que la tarjeta plegada, sin texto.
  const { default: DailyCard } = await vite.ssrLoadModule('/src/components/DailyCard.jsx')
  assert.match(renderToStaticMarkup(createElement(DailyCard, { today: TODAY, data: base() })), /^<div aria-hidden="true" class="card h-\[[\d.]+rem\]"><\/div>$/)
  const { DailySettings } = await vite.ssrLoadModule('/src/components/cloud/SettingsModal.jsx')
  assert.match(renderToStaticMarkup(createElement(DailySettings)), /role="switch" aria-checked="true" aria-label="Modos, detonantes y sabiduría diaria"/)
  const read = (f) => readFileSync(new URL(`../src/components/${f}`, import.meta.url), 'utf8')
  assert.match(read('DailyCard.jsx'), /return on \? <DailyCardBody .*\/> : null/)
  // En Hoy va en la cabecera, fuera de la tarjeta: apagado, sigue ahí para volver a encenderlo.
  assert.match(read('TodayView.jsx').split('</header>')[0], /<DailySwitch /)
  assert.match(read('cloud/SettingsModal.jsx'), /<DailySwitch \/>/)
})

// ---------- Esfera de Dipas ----------

test('esfera: reposo, pensando y por confirmar; el estado va en el nombre, se anuncia y cambia el dibujo', async () => {
  const { orbState, default: DipasOrb } = await vite.ssrLoadModule('/src/components/dipas/DipasOrb.jsx')
  const { default: DipasLauncher } = await vite.ssrLoadModule('/src/components/dipas/DipasLauncher.jsx')
  assert.deepEqual([{}, { busy: true }, { hasPending: true }, { busy: true, hasPending: true }].map(orbState), ['rest', 'thinking', 'alert', 'thinking'])
  const orb = (state) => renderToStaticMarkup(createElement(DipasOrb, { state })).replace(/data-state="\w+"/, '')
  assert.equal(new Set(['rest', 'thinking', 'alert'].map(orb)).size, 3, 'no solo color')
  const html = (state, hidden = false) => renderToStaticMarkup(createElement(DipasLauncher, { state, hidden }))
  assert.match(html('rest'), /aria-label="Abrir Dipas, asistente".*role="status"[^>]*><\/span>/s)
  assert.match(html('thinking'), /aria-label="Abrir Dipas, asistente\. Dipas está pensando…".*role="status"[^>]*>Dipas está pensando…</s)
  assert.match(html('alert'), /asistente\. Dipas espera tu confirmación\.".*role="status"[^>]*>Dipas espera tu confirmación\.</s)
  assert.match(html('alert', true), /tabindex="-1" aria-hidden="true".*role="status"[^>]*><\/span>/s)
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  assert.match(css.slice(css.indexOf('prefers-reduced-motion: reduce')), /\.orb\[data-live\] > \* \{ animation: none !important; \}/)
})

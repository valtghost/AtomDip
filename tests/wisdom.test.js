// Tarjeta diaria de «Hoy»: integridad del banco, elección por fecha, formato «— Autor» e interruptor en Ajustes.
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
import { cardOf, DAILY_KEY, readDaily, saveDaily, strideOf, wisdomFor } from '../src/lib/wisdom.js'
import { WISDOM, WISDOM_CATEGORIES, WISDOM_KINDS } from '../src/lib/wisdomBank.js'

const TODAY = '2026-12-24'
const memory = (o = {}) => { const m = new Map(Object.entries(o)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } }
let vite
before(async () => { vite = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } }) })
after(() => vite.close())
afterEach(() => { delete globalThis.localStorage })

test('banco: de 40 a 60 entradas, sin repetidas, con las cuatro categorías y los dos idiomas', () => {
  assert.ok(WISDOM.length >= 40 && WISDOM.length <= 60, String(WISDOM.length))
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
  for (const a of ['Sócrates', 'Marco Aurelio', 'Epicteto', 'Séneca', 'Dhammapada', 'Proverbios', 'Nietzsche', 'Camus', 'Dostoyevski', 'Tolstói', 'Frankl']) assert.ok(authors.includes(a), a)
})

test('integridad: una cita lleva obra, traducción y enlace; una paráfrasis lo dice; un principio no tiene autor', () => {
  for (const w of WISDOM) {
    if (w.kind === 'quote') {
      assert.match(w.url, /^https:\/\/(?:www\.gutenberg\.org|en\.wikisource\.org|api\.getbible\.net)\//, w.id)
      assert.match(w.es.ref, /Reina-Valera, 1909|traducción propia de la versión inglesa de/, w.id)
      assert.match(w.en.ref, /translated by|King James Version/, w.id)
      assert.doesNotMatch(w.es.by, /paráfrasis/)
      assert.doesNotMatch(`${w.es.by}`, /Camus|Frankl|Buda/, 'con derechos vigentes o de atribución dudosa: nunca como cita suya')
    } else if (w.kind === 'idea') {
      assert.match(w.es.by, /\(paráfrasis\)$/, w.id)
      assert.match(w.en.by, /\(paraphrase\)$/, w.id)
    } else assert.match(w.es.by, /^(?:Principio de neurociencia|Psicología del hábito|Neurociencia \/ Hábitos)$/, w.id)
  }
  const five = WISDOM.find((w) => w.id === 'mind-five-seconds')
  assert.match(five.es.text, /No es magia ni neurociencia probada/)
})

test('formato: comillas solo en las citas, y la fuente siempre como «— Autor»', () => {
  for (const w of WISDOM) for (const l of ['es', 'en']) {
    const c = cardOf(w, l)
    assert.match(c.source, /^— \S/, w.id)
    assert.equal(/^[«“].*[»”]$/s.test(c.text), w.kind === 'quote', w.id)
  }
  assert.equal(cardOf(WISDOM.find((w) => w.id === 'aurelius-be'), 'es').source, '— Marco Aurelio')
})

test('elección: depende solo de la fecha, recorre todo el banco sin repetir y «ver otra» no adelanta la de mañana', () => {
  const n = WISDOM.length
  assert.equal(wisdomFor(TODAY), wisdomFor(TODAY))
  const run = Array.from({ length: n }, (_, i) => wisdomFor(shiftDay(TODAY, i)).id)
  assert.equal(new Set(run).size, n)
  assert.equal(wisdomFor(shiftDay(TODAY, n)).id, run[0])
  assert.ok(run.filter((id, i) => i && WISDOM.find((w) => w.id === id).cat === WISDOM.find((w) => w.id === run[i - 1]).cat).length < n / 4)
  const others = Array.from({ length: 5 }, (_, i) => wisdomFor(TODAY, i + 1).id)
  assert.equal(new Set([...others, run[0], run[1], wisdomFor(shiftDay(TODAY, -1)).id]).size, 8)
  for (let k = 1; k < 80; k++) assert.equal(new Set(Array.from({ length: k }, (_, i) => (i * strideOf(k)) % k)).size, k)
  assert.ok(wisdomFor('1969-12-31'))
})

test('leída y «ver otra» valen solo hoy, en este navegador', () => {
  const store = memory()
  saveDaily({ day: TODAY, skip: 2, read: true }, store)
  assert.deepEqual(readDaily(TODAY, store), { day: TODAY, skip: 2, read: true })
  assert.deepEqual(readDaily('2026-12-25', store), { day: '2026-12-25', skip: 0, read: false })
  assert.deepEqual(readDaily(TODAY, memory({ [DAILY_KEY]: '{roto' })), { day: TODAY, skip: 0, read: false })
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

test('Hoy y Ajustes: la tarjeta se pinta con su fuente, y apagada no ocupa nada', async () => {
  // El HTML del servidor usa la apariencia inicial (activada): lo apagado se comprueba en el componente.
  const { default: DailyCard } = await vite.ssrLoadModule('/src/components/DailyCard.jsx')
  const html = renderToStaticMarkup(createElement(DailyCard, { today: TODAY }))
  const c = cardOf(wisdomFor(TODAY), 'es')
  assert.ok(html.includes(`>${c.source}</figcaption>`) && html.includes(c.text.replaceAll('"', '&quot;')))
  assert.match(html, /Ver otra.*Marcar como leída/s)
  assert.match(readFileSync(new URL('../src/components/DailyCard.jsx', import.meta.url), 'utf8'), /return on \? <Card key=\{today\} today=\{today\} \/> : null/)
  const { DailySettings } = await vite.ssrLoadModule('/src/components/cloud/SettingsModal.jsx')
  assert.match(renderToStaticMarkup(createElement(DailySettings)), /role="switch" aria-checked="true" aria-label="Mostrar la reflexión diaria"/)
})

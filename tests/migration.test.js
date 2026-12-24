// De categorías a bloque + etiqueta: sin perder nada, repetible y segura con versiones anteriores abiertas.
// fixtures/finance-v1.json lo generó la última versión con categorías (datos y huella de sincronización).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { defaultFinance, expenseTitle, filterMovements, formatMoney, groupByTag, NO_TAG, parseAmount, periodOf, periodSummary, sumCents, validateFinance } from '../src/lib/finance.js'
import { FINANCE_KEY, forgetLegacy, LEGACY_KEY, loadFinance, saveFinance } from '../src/lib/financeStorage.js'
import { baseOf, buildDoc, changedSections, isEmptyDoc, parseRow, rebaseMeta, SCHEMA, toRow } from '../src/lib/cloud/document.js'
import { createLocal, META_KEY } from '../src/lib/cloud/local.js'
import { createEngine } from '../src/lib/cloud/engine.js'
import { AUTH_KEY } from '../src/lib/cloud/local.js'
import { saveTagged, suggestTags } from '../src/lib/tags.js'
import { processRecurring } from '../src/lib/recurrence.js'
import { fromKey } from '../src/lib/dates.js'
import { TODAY } from './helpers.js'

const V1 = JSON.parse(readFileSync(new URL('./fixtures/finance-v1.json', import.meta.url), 'utf8'))
const old = () => structuredClone(V1.finance)
const byId = (f) => Object.fromEntries(f.expenses.map((e) => [e.id, [e.block, e.tag, e.description]]))
function memory(init = {}, limit = Infinity) {
  const map = new Map(Object.entries(init).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]))
  return { map, getItem: (k) => map.get(k) ?? null, removeItem: (k) => map.delete(k), key: (i) => [...map.keys()][i], get length() { return map.size },
    setItem(k, v) { const size = [...map].reduce((n, [a, b]) => n + (a === k ? 0 : b.length), 0) + v.length; if (size > limit) throw Object.assign(new Error('q'), { name: 'QuotaExceededError' }); map.set(k, v) } }
}

test('cada gasto conserva monto, fecha y descripción; su categoría pasa a bloque + etiqueta', () => {
  const f = validateFinance(old(), TODAY)
  assert.deepEqual(byId(f), { e1: ['needs', 'Comida', ''], e2: ['wants', 'Antojos', 'Galleta'], e3: ['needs', 'Mascota', 'x'], 'auto-g@2026-12-05': ['wants', 'Viajes', 'Gym'] })
  assert.deepEqual([f.fixedExpenses[0].block, f.fixedExpenses[0].tag], ['wants', 'Viajes'])
  assert.deepEqual(f.expenses.map((e) => [e.id, e.amount, e.date, e.createdAt]), V1.finance.expenses.map((e) => [e.id, e.amount, e.date, e.createdAt]))
  assert.equal(f.currency, 'MXN') // la moneda guardada no cambia
  assert.deepEqual(f.budgetSplit, V1.finance.budgetSplit)
  assert.deepEqual(f.tags.map((t) => t.name).sort(), ['Antojos', 'Comida', 'Mascota', 'Viajes']) // «Ahorro» era de fábrica y no se usó
  assert.ok(!JSON.stringify(f).includes('categor'))
  const m = periodSummary(f, periodOf('monthly', fromKey(TODAY)), TODAY)
  assert.deepEqual(m.blocks.map((b) => b.spent), [1600, 8900, 0])
  assert.deepEqual(processRecurring({ ...f, fixedExpenses: f.fixedExpenses.map((r) => ({ ...r, lastProcessed: '2026-12-31' })) }, '2027-01-05').expenses.at(-1).tag, 'Viajes')
})

test('es repetible y determinista; tolera categorías perdidas, dañadas o personalizadas sin usar', () => {
  const f = validateFinance(old(), TODAY)
  assert.deepEqual(validateFinance(f, TODAY), f)
  assert.deepEqual(validateFinance(old(), TODAY), f)
  const odd = validateFinance({ categories: [null, { id: 'a', name: 'Mascota', color: 'x', block: 'zzz' }, { id: 'c', name: 'Comida', color: 'teal', block: 'needs' }], expenses: [{ id: 'e', amount: 5, date: TODAY, categoryId: 'borrada' }, { id: 'n', amount: 5, date: TODAY, categoryId: 'a' }] }, TODAY)
  assert.deepEqual(byId(odd), { e: ['needs', '', ''], n: ['needs', 'Mascota', ''] })
  assert.deepEqual(odd.tags, [{ name: 'Mascota', block: 'needs' }])
  assert.equal(odd.currency, 'MXN')
  assert.equal(validateFinance({}).currency, 'PEN')
  // Un gasto ya migrado manda sobre cualquier resto del formato antiguo.
  assert.deepEqual(byId(validateFinance({ categories: old().categories, expenses: [{ id: 'e', amount: 5, date: TODAY, categoryId: 'com', block: 'wants', tag: '' }] })), { e: ['wants', '', ''] })
})

test('usuarios nuevos: soles y sin etiquetas; "S/ 25.50" es un monto', () => {
  assert.equal(defaultFinance().currency, 'PEN')
  assert.deepEqual(defaultFinance().tags, [])
  assert.match(formatMoney(2550), /^S\/\s25\.50$/)
  assert.equal(parseAmount('S/ 25.50'), 2550)
  assert.equal(parseAmount('s/.25'), 2500)
})

test('navegador: la clave antigua queda intacta y lo que registre una pestaña vieja se recoge una vez', () => {
  const raw = JSON.stringify(old())
  const s = memory({ [LEGACY_KEY]: raw })
  const f = loadFinance(s)
  saveFinance(f, s)
  assert.equal(s.map.get(LEGACY_KEY), raw)
  assert.deepEqual(loadFinance(s), f)

  const late = { id: 'late', amount: 700, date: TODAY, description: 'Pan', categoryId: 'com', createdAt: Date.now() + 1000 }
  s.setItem(LEGACY_KEY, JSON.stringify({ ...old(), expenses: [...old().expenses, late] }))
  const got = loadFinance(s)
  assert.equal(got.expenses.length, f.expenses.length + 1)
  assert.deepEqual(byId(got).late, ['needs', 'Comida', 'Pan'])
  // Si luego se borra, no reaparece.
  saveFinance({ ...got, expenses: f.expenses }, s)
  assert.deepEqual(loadFinance(s).expenses, f.expenses)
  // Lo borrado antes de que existiera la marca tampoco vuelve desde la copia.
  saveFinance({ ...f, expenses: [] }, s)
  assert.deepEqual(loadFinance(s).expenses, [])
  forgetLegacy(s)
  assert.deepEqual([...s.map.keys()], [FINANCE_KEY])
})

test('sin espacio para las dos versiones: cede la copia, nunca los datos', () => {
  const raw = JSON.stringify(old())
  const text = JSON.stringify(validateFinance(old(), TODAY))
  const s = memory({ [LEGACY_KEY]: raw }, Math.max(raw.length, text.length) + 200)
  saveFinance(loadFinance(s), s)
  assert.equal(s.getItem(LEGACY_KEY), null)
  assert.equal(loadFinance(s).expenses.length, 4)
  const tiny = memory({ [LEGACY_KEY]: raw }, 50)
  tiny.map.set(LEGACY_KEY, raw)
  const big = memory({}, raw.length + 5)
  big.map.set(LEGACY_KEY, raw)
  assert.throws(() => saveFinance({ ...loadFinance(big), pad: 'x'.repeat(5000) }, big))
  assert.equal(big.getItem(LEGACY_KEY), raw)
})

test('nube: un documento antiguo se migra al leerlo y una versión anterior no puede pisar el nuevo', () => {
  const doc = parseRow({ app: 'atomdip', habits: { habits: [], completions: {} }, finance: old(), dipas: {} })
  assert.equal(doc.finance.expenses.find((e) => e.id === 'e2').tag, 'Antojos')
  assert.deepEqual(parseRow(JSON.parse(JSON.stringify(toRow(doc)))), doc)
  assert.equal(SCHEMA, 12) // una app con un número menor se detiene al ver uno mayor (engine) y la tabla rechaza bajar de versión:
  assert.match(readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'), /new\.schema_version < old\.schema_version/)
  assert.equal(isEmptyDoc(buildDoc({ finance: { currency: 'MXN', categories: [{ id: 'c', name: 'Comida', color: 'teal', block: 'needs' }] } })), true)
  assert.equal(isEmptyDoc(buildDoc({ finance: { ...defaultFinance(), currency: 'USD' } })), false)
})

test('migrar no cuenta como un cambio del usuario ni crea conflictos entre dispositivos', async () => {
  const meta = { owner: 'ana', version: 'v1', prints: V1.meta.prints, processed: V1.meta.processed, empty: false, at: 1 }
  const now = buildDoc({ finance: old() })
  assert.deepEqual(changedSections(now, meta), ['finance'])
  assert.deepEqual(changedSections(now, rebaseMeta(meta, old())), [])
  const edited = { ...old(), expenses: old().expenses.slice(1) }
  assert.equal(rebaseMeta(meta, edited), meta) // había cambios sin subir: siguen contando
  assert.deepEqual(changedSections(buildDoc({ finance: edited }), rebaseMeta(meta, old())), ['finance'])

  // El otro dispositivo, ya actualizado, añadió un gasto: aquí baja sin preguntar.
  const theirs = buildDoc({ finance: { ...now.finance, expenses: [...now.finance.expenses, { id: 'n', amount: 100, date: TODAY, block: 'wants', tag: 'Cine' }] } })
  const row = { data: JSON.parse(JSON.stringify(toRow(theirs))), version: 'v2', schema_version: 2, updated_at: '' }
  const remote = { head: async () => row, fetch: async () => row, write: async (_u, _d, _v, prev) => { assert.notEqual(prev, 'v2', 'no debía escribir'); return false } }
  const s = memory({ [LEGACY_KEY]: old(), [META_KEY]: meta, [AUTH_KEY]: { user: { id: 'ana' } } })
  const engine = createEngine({ remote, local: createLocal(s, () => {}), timers: { setTimeout: () => 0, clearTimeout() {} } })
  engine.setUser('ana')
  await engine.sync()
  assert.equal(engine.state.phase, 'synced')
  assert.equal(loadFinance(s).expenses.length, 5)
  assert.equal(JSON.parse(s.getItem(META_KEY)).schema, SCHEMA)
  assert.deepEqual(baseOf(theirs).prints, JSON.parse(s.getItem(META_KEY)).prints)
})

test('otra cuenta en el mismo navegador: la copia anterior no se queda', () => {
  const s = memory({ [LEGACY_KEY]: old() })
  const local = createLocal(s, () => {})
  local.write(buildDoc({}))
  assert.ok(s.getItem(LEGACY_KEY)) // la misma cuenta la conserva
  local.forget('ana')
  assert.equal(s.getItem(LEGACY_KEY), null)
  local.write({ ...buildDoc({}), finance: old() }) // copia de seguridad guardada por una versión anterior
  assert.equal(JSON.parse(s.getItem(FINANCE_KEY)).expenses[0].tag, 'Comida')
})

test('etiquetas: se guardan solas, sin duplicar, se sugieren y se olvidan si eran un error', () => {
  const add = (s, x) => saveTagged(s, x, null, (st, it) => ({ ...st, expenses: [...st.expenses, it] }))
  const edit = (s, x) => saveTagged(s, x, s.expenses.find((e) => e.id === x.id), (st, it) => ({ ...st, expenses: st.expenses.map((e) => (e.id === it.id ? { ...e, ...it } : e)) }))
  let s = add(defaultFinance(), { id: '1', amount: 300, date: TODAY, block: 'wants', tag: '  Comida ', description: '' })
  s = add(s, { id: '2', amount: 700, date: TODAY, block: 'needs', tag: 'comída', description: '' })
  s = add(s, { id: '3', amount: 100, date: TODAY, block: 'needs', tag: '', description: '' })
  assert.deepEqual(s.expenses.map((e) => e.tag), ['Comida', 'Comida', ''])
  assert.deepEqual(s.tags, [{ name: 'Comida', block: 'needs' }])
  s = add(s, { id: '4', amount: 100, date: TODAY, block: 'needs', tag: 'Txi', description: '' })
  s = edit(s, { id: '4', block: 'needs', tag: 'Taxi' })
  assert.deepEqual(s.tags.map((t) => t.name), ['Comida', 'Taxi'])
  assert.deepEqual(edit(s, { id: '4', amount: 5 }).expenses[3].tag, 'Taxi') // editar solo el monto no la quita
  assert.deepEqual(suggestTags(s, { query: 'c' }), ['Comida'])
  assert.deepEqual(suggestTags(s, { query: 'taxi' }), [])
  assert.deepEqual(groupByTag(s.expenses).map((g) => [g.tag, g.block, g.total]), [['Comida', 'needs', 1000], ['', 'needs', 100], ['Taxi', 'needs', 100]])
  const find = (f) => filterMovements(s, f).expenses.map((e) => e.id).join()
  assert.deepEqual([find({ tag: 'Comida' }), find({ tag: NO_TAG }), find({ block: 'wants' }), find({ query: 'COMIDA' })], ['1,2', '3', '1', '1,2'])
  assert.equal(sumCents(filterMovements(s, { tag: 'Comida', block: 'needs' }).expenses), 700)
  assert.deepEqual(s.expenses.map(expenseTitle), ['Comida', 'Comida', 'Necesidades', 'Taxi'])
})

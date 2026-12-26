// Nuevo gasto → Ahorro / Inversión → Nueva inversión: un solo descuento, los dos formularios se cierran a la vez y todo cuadra.
// Usa los formularios y las acciones de verdad (FinanceView, useFinance, useInvestments), sin navegador: ver shallow.js.
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createElement } from 'react'
import { addDays, fromKey, toKey } from '../src/lib/dates.js'
import { defaultFinance, periodOf, periodSummary, validateFinance } from '../src/lib/finance.js'
import { FINANCE_KEY } from '../src/lib/financeStorage.js'
import { purchaseId } from '../src/lib/investments.js'
import { pyramid } from '../src/lib/pyramid.js'
import { markOf } from '../src/awareness/marks.js'
import { mount } from './shallow.js'

const today = toKey(new Date())
const day = (n) => toKey(addDays(fromKey(today), n))
let vite, mod
before(async () => {
  vite = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } })
  const load = (f) => vite.ssrLoadModule(f)
  mod = { View: (await load('/src/components/FinanceView.jsx')).default, useFinance: (await load('/src/lib/useFinance.js')).useFinance, useInvestments: (await load('/src/lib/useInvestments.js')).useInvestments }
})
after(() => vite.close())

let store
beforeEach(() => {
  store = new Map()
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)) }, removeItem: (k) => store.delete(k) }
  globalThis.requestAnimationFrame = (fn) => { fn(); return 0 }
})

// La pantalla de Finanzas con S/ 1000 de ingreso este mes.
function screen(finance = {}) {
  store.set(FINANCE_KEY, JSON.stringify(validateFinance({ ...defaultFinance(), currency: 'PEN', currencySet: true, extras: [{ id: 's', amount: 100000, date: today, description: 'Pago' }], ...finance })))
  const host = mount(createElement(function Host() {
    const fin = mod.useFinance({})
    const invest = mod.useInvestments(fin)
    return createElement(mod.View, { fin, invest, debts: { debts: { items: [] } }, goalsApi: {}, goals: { items: [] }, profile: {}, yearArchive: { hidden: () => 0, hiddenTo: () => '' } })
  }))
  const view = mount(host.get('FinanceView'))
  const sync = () => { view.update(host.get('FinanceView').props); return host.get('FinanceView').props }
  const s = {
    view,
    get finance() { return sync().fin.finance },
    get investments() { return sync().invest.investments.items },
    get invest() { return sync().invest },
    get fin() { return sync().fin },
    get available() { return periodSummary(s.finance, periodOf('monthly', fromKey(today)), today).available },
    floor: (cut = '') => { const p = sync(); return pyramid({ finance: p.fin.finance, investments: p.invest.investments, goals: { items: [] }, today, day: cut }).growth.have },
    open(kind, item) {
      sync()
      if (item) view.get('Pyramid').props.onAssign(item) // abre «Editar gasto»
      else view.get((e) => e.type === 'button' && e.props['data-magnet'] && JSON.stringify(e.props.children.props.children).includes('Gasto')).props.onClick()
      const form = mount(view.get('MovementModal'))
      const refresh = () => { sync(); if (view.has('MovementModal')) form.update(view.get('MovementModal').props); return form }
      return { form: refresh, submit: () => refresh().get('Modal').props.onSubmit({ preventDefault() {} }) }
    },
  }
  return s
}
// En el gasto: monto (si hay), bloque, Inversión y «Añadir inversión». Devuelve el formulario de la inversión.
function addInvestment({ form }, amount) {
  if (amount) form().get('MoneyFields').props.money.setAmount(amount)
  form().get('BlockPicker').props.onChange('savings')
  form().get('SavingLink').props.onChange({ subtype: 'investment' })
  form().get('SavingLink').props.onAdd('investment')
  const nested = mount(form().get('NewInvestmentModal'))
  return mount(nested.get('InvestmentModal'))
}
const fill = (inv, name, amount) => {
  inv.get('Select').props.onChange('custom')
  inv.get((e) => e.type === 'input' && e.props.maxLength === 60).props.onChange({ target: { value: name } })
  if (amount) inv.get('MoneyFields').props.money.setAmount(amount)
}
const save = (inv) => inv.get('Modal').props.onSubmit({ preventDefault() {} })

test('gasto sin monto + inversión de S/ 200: un movimiento, los dos formularios cerrados y todo descontado', () => {
  const s = screen()
  const inv = addInvestment(s.open('expense'))
  fill(inv, 'Mi puesto', '200')
  save(inv)
  assert.equal(s.investments.length, 1)
  const [{ id }] = s.investments
  assert.deepEqual(s.finance.expenses.map((e) => [e.id, e.amount, e.date, e.block, e.subtype, e.investmentId]), [[purchaseId(id), 20000, today, 'savings', 'investment', id]])
  assert.equal(s.view.has('MovementModal'), false)
  assert.deepEqual(s.view.get('SavedNote').props.item, { name: 'Mi puesto', amount: 20000 })
  assert.equal(s.available, 80000)
  const sum = periodSummary(s.finance, periodOf('monthly', fromKey(today)), today)
  assert.equal(sum.blocks.find((b) => b.id === 'savings').spent, 20000)
  assert.equal(s.floor(), 20000)
  s.view.get('Segmented').props.onChange('history')
  assert.deepEqual(s.view.get('FinanceHistory').props.finance.expenses.map((e) => e.amount), [20000])
})

test('guardar dos veces (doble toque) no crea ni descuenta otra vez', () => {
  const s = screen()
  const inv = addInvestment(s.open('expense'))
  fill(inv, 'Oro', '200')
  save(inv); save(inv)
  assert.deepEqual([s.investments.length, s.finance.expenses.length, s.available], [1, 1, 80000])
})

test('el gasto ya tenía monto: se propone; si se cambia, se avisa y vale el de la inversión, una sola vez', () => {
  const s = screen()
  const same = addInvestment(s.open('expense'), '150')
  assert.equal(same.get('MoneyFields').props.money.amount, '150')
  const note = () => mount(same.get('Recording')).all('p').length
  assert.equal(note(), 1)
  fill(same, 'Oro', '200')
  assert.equal(note(), 2) // «Tu gasto decía S/ 150.00: se registrará S/ 200.00.»
  save(same)
  assert.deepEqual([s.finance.expenses.map((e) => e.amount), s.available], [[20000], 80000])
})

test('cancelar la inversión, o que no se pueda guardar, deja el gasto como estaba y no registra nada', () => {
  const s = screen()
  const expense = s.open('expense')
  const inv = addInvestment(expense, '35.50')
  expense.form().get('TagField').props.onChange('cripto')
  save(inv) // sin nombre
  assert.ok(expense.form().has('NewInvestmentModal'))
  inv.get('Modal').props.onClose()
  const form = expense.form()
  assert.deepEqual([form.has('NewInvestmentModal'), form.get('MoneyFields').props.money.amount, form.get('SavingLink').props.value.subtype, form.get('TagField').props.value], [false, '35.50', 'investment', 'cripto'])
  assert.deepEqual([s.investments.length, s.finance.expenses.length, s.available], [0, 0, 100000])
  expense.submit() // y el gasto se sigue pudiendo guardar por su cuenta
  assert.deepEqual([s.finance.expenses.map((e) => e.amount), s.available], [[3550], 96450])
})

test('la etiqueta y el detonante escritos en el gasto pasan al movimiento', () => {
  const s = screen()
  const expense = s.open('expense')
  addInvestment(expense)
  expense.form().get('TagField').props.onChange('BITCOIN')
  expense.form().get('AwarenessPicker').props.onChange('deseo_impulso')
  const fresh = mount(mount(expense.form().get('NewInvestmentModal')).get('InvestmentModal'))
  fill(fresh, 'BTC', '10')
  save(fresh)
  assert.equal(s.finance.expenses[0].tag, 'BITCOIN')
  assert.equal(markOf('expense', s.finance.expenses[0].id), 'deseo_impulso')
})

test('editar un gasto que ya existía: se vincula y no se registra otro', () => {
  const s = screen({ expenses: [{ id: 'g', amount: 5000, date: today, block: 'savings', subtype: 'investment', tag: '', description: '', createdAt: 1 }] })
  const expense = s.open('expense', s.finance.expenses[0])
  const inv = addInvestment(expense)
  fill(inv, 'Oro')
  save(inv)
  assert.ok(s.view.has('MovementModal'))
  assert.equal(expense.form().get('SavingLink').props.value.investmentId, s.investments[0].id)
  expense.submit()
  assert.deepEqual(s.finance.expenses.map((e) => [e.id, e.amount, e.investmentId]), [['g', 5000, s.investments[0].id]])
  assert.equal(s.available, 95000)
})

test('corregir la inversión corrige el gasto; eliminarla lo conserva, y borrar el gasto devuelve el saldo', () => {
  const s = screen()
  const inv = addInvestment(s.open('expense'))
  fill(inv, 'Oro', '200')
  save(inv)
  const [{ id }] = s.investments
  assert.equal(s.invest.edit(id, { costBasis: 30000 }).ok, true)
  assert.deepEqual([s.finance.expenses.length, s.available, s.floor()], [1, 70000, 30000])
  assert.equal(s.invest.remove(id).ok, true)
  assert.deepEqual([s.finance.expenses.length, s.available, s.floor()], [1, 70000, 30000]) // el dinero salió: Disponible, Historial y pirámide dicen lo mismo
  assert.equal(s.fin.deleteExpense(purchaseId(id)).ok, true)
  assert.deepEqual([s.finance.expenses.length, s.available, s.floor()], [0, 100000, 0])
})

test('«Empezar de 0»: la compra de después del corte llena la pirámide y la de antes no', () => {
  const s = screen()
  const inv = addInvestment(s.open('expense'))
  fill(inv, 'Oro', '200')
  save(inv)
  assert.equal(s.floor(today), 20000)
  assert.equal(s.floor(day(1)), 0)
})

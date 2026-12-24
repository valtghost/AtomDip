// Costo por unidad: sale del monto y la cantidad, no se pide ni se guarda.
import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { unitCost, unitCostText, validateInvestments } from '../src/lib/investments.js'

const Q = (n) => Math.round(n * 1e8)
const flat = (s) => s.replace(/[\u00a0\u202f]/g, ' ')

test('compra al por mayor: 100 entre 60 colonias son 1.67 por unidad, marcado como aproximado', () => {
  assert.deepEqual(unitCost(10000, Q(60)), { amount: 1.67, digits: 2, exact: false })
  assert.match(flat(unitCostText(10000, Q(60), 'PEN', { assetType: 'custom' })), /^≈ S\/ 1\.67 por unidad$/)
})

test('exacto cuando lo es, y nunca 0.00 con muchas unidades', () => {
  assert.deepEqual(unitCost(10000, Q(50)), { amount: 2, digits: 2, exact: true })
  const u = unitCost(100, Q(3000)) // S/ 1 entre 3000
  assert.ok(u.amount > 0 && u.digits > 2)
  assert.ok(Math.abs(u.amount - 1 / 3000) / (1 / 3000) < 0.02)
})

test('cantidades fraccionarias (cripto) y otra moneda', () => {
  assert.equal(unitCost(5000, Q(0.0005)).amount, 100000)
  assert.equal(unitCost(100, 1).amount, 100000000)
  assert.match(unitCostText(5000, Q(0.0005), 'USD', { assetType: 'crypto' }), /100.000/)
  assert.match(unitCostText(5000, Q(2), 'USD', { assetType: 'gold', unit: 'g' }), /por gramo$/)
})

test('sin cantidad o con datos malos no hay costo unitario', () => {
  for (const [c, q] of [[10000, 0], [10000, undefined], [10000, NaN], [0, Q(1)], [-5, Q(1)], [1.5, Q(1)]]) assert.equal(unitCost(c, q), null)
  assert.equal(unitCostText(10000, null, 'PEN'), '')
})

test('no se guarda: es un dato derivado; y el alta no pide el precio actual', () => {
  assert.ok(!JSON.stringify(validateInvestments({ items: [{ id: 'a', unitCost: 1.67 }] })).includes('unitCost'))
  const form = readFileSync(new URL('../src/components/finance/InvestmentModals.jsx', import.meta.url), 'utf8')
  assert.match(form, /Costo unitario/)
})

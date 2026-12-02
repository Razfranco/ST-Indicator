import assert from 'node:assert/strict'
import test from 'node:test'
import { addWebsiteIncome, websiteReceipts } from '../src/lib/websiteCashflow.ts'

test('verified website orders contribute their VAT-exclusive value to the Israeli payment month', () => {
  const order = { id: 'a', amount: 1990, status: 'paid', paid_at: '2026-11-30T22:10:00Z' }
  const receipts = websiteReceipts([
    order,
    { ...order, status: 'fulfilled' },
    { ...order, id: 'b', amount: 990 },
    { ...order, id: 'c', status: 'pending' },
    { ...order, id: 'd', status: 'refunded' },
  ])
  assert.equal(receipts.length, 2)
  assert.deepEqual(
    receipts.map(({ month, grossCents, vatCents, netCents }) => [month, grossCents, vatCents, netCents]),
    [['2026-12', 199000, 30356, 168644], ['2026-12', 99000, 15102, 83898]],
  )
  const [november, december] = addWebsiteIncome([
    { key: '2026-11', income: 100, net: 100, hasData: true },
    { key: '2026-12', income: 767, net: 116, hasData: true },
  ], receipts)
  assert.equal(november.income, 100)
  assert.equal(december.websiteGross, 2980)
  assert.equal(december.websiteVat, 454.58)
  assert.equal(december.websiteIncome, 2525.42)
  assert.equal(december.income, 3292.42)
  assert.equal(december.net, 2641.42)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { removeVat } from '../src/lib/vat.ts'

test('removeVat extracts 18% VAT from a gross amount, rounded to agorot', () => {
  assert.deepEqual(removeVat(1180), { net: 1000, vat: 180 })
  assert.deepEqual(removeVat(100), { net: 84.75, vat: 15.25 })
  assert.deepEqual(removeVat(0), { net: 0, vat: 0 })
})

test('removeVat keeps net + vat equal to the gross amount', () => {
  for (const gross of [1, 99.99, 333.33, 4999, 12345.67]) {
    const { net, vat } = removeVat(gross)
    assert.equal(Math.round((net + vat) * 100), Math.round(gross * 100))
  }
})

test('billingAmountAndNote stores the net amount and records the gross in the note when VAT is removed', async () => {
  const { billingAmountAndNote } = await import('../src/lib/vat.ts')
  assert.deepEqual(billingAmountAndNote(1180, true, ' hyp '), { amount: 1000, billing_note: 'hyp · הוזן 1,180 ₪ כולל מע״מ, נוכה מע״מ 18%' })
  assert.deepEqual(billingAmountAndNote(1180, true, ''), { amount: 1000, billing_note: 'הוזן 1,180 ₪ כולל מע״מ, נוכה מע״מ 18%' })
  assert.deepEqual(billingAmountAndNote(767, false, 'hyp'), { amount: 767, billing_note: 'hyp' })
  assert.deepEqual(billingAmountAndNote(767, false, '  '), { amount: 767, billing_note: null })
})

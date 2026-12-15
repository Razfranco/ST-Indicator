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

test('billingAmountAndNote stores the net amount and the VAT separately, keeping the note clean', async () => {
  const { billingAmountAndNote } = await import('../src/lib/vat.ts')
  assert.deepEqual(billingAmountAndNote(1180, true, ' hyp '), { amount: 1000, vat_amount: 180, billing_note: 'hyp' })
  assert.deepEqual(billingAmountAndNote(2300, true, ''), { amount: 1949.15, vat_amount: 350.85, billing_note: null })
  assert.deepEqual(billingAmountAndNote(767, false, 'hyp'), { amount: 767, vat_amount: 0, billing_note: 'hyp' })
})

test('expenseAmount credits VAT and only sends vat_amount when there is VAT now or before', async () => {
  const { expenseAmount } = await import('../src/lib/vat.ts')
  assert.deepEqual(expenseAmount(1180, true, 0), { amount: 1000, vat_amount: 180 })
  // Unchanged rows without VAT omit the field, so saving works even before the column exists.
  assert.deepEqual(expenseAmount(500, false, undefined), { amount: 500 })
  assert.deepEqual(expenseAmount(500, false, 0), { amount: 500 })
  // Unchecking VAT on a row that had it clears the stored VAT.
  assert.deepEqual(expenseAmount(500, false, 76.27), { amount: 500, vat_amount: 0 })
})

test('grossAmount restores the amount that was typed before VAT was removed', async () => {
  const { grossAmount } = await import('../src/lib/vat.ts')
  assert.equal(grossAmount(1949.15, 350.85), 2300)
  assert.equal(grossAmount(500, undefined), 500)
})

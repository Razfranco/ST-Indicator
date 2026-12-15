import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freshDb } from './harness.mjs'

test('both expense tables get a VAT credit column that defaults to zero and rejects negatives', async () => {
  const db = await freshDb()
  for (const table of ['additional_expenses', 'fixed_expenses']) {
    const { rows } = await db.query(`select column_default, is_nullable from information_schema.columns
      where table_schema='public' and table_name=$1 and column_name='vat_amount'`, [table])
    assert.deepEqual(rows, [{ column_default: '0', is_nullable: 'NO' }], table)
  }
  await assert.rejects(db.query(`insert into fixed_expenses(expense_name,amount,recurrence,start_date,vat_amount) values('x',1,'monthly',current_date,-1)`))
})

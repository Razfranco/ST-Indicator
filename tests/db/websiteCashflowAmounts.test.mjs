import { test } from 'node:test'
import assert from 'node:assert/strict'
import { asUser, freshDb, makeUser } from './harness.mjs'

test('website amounts are positive, unique per order and restricted to business users', async t => {
  const db = await freshDb()
  t.after(() => db.close())
  const owner = await makeUser(db, { business: true })
  const mentor = await makeUser(db, { mentor: true })
  const id = crypto.randomUUID()
  const insert = 'insert into website_cashflow_amounts(order_id, gross_cents) values ($1, $2)'
  await asUser(db, owner, async tx => {
    await tx.query(insert, [id, 299000])
    const updated = await tx.query('update website_cashflow_amounts set gross_cents=150000 where order_id=$1 returning gross_cents', [id])
    assert.equal(updated.rows[0].gross_cents, 150000)
    const reset = await tx.query('delete from website_cashflow_amounts where order_id=$1 returning order_id', [id])
    assert.equal(reset.rows[0].order_id, id)
  })
  await db.query(insert, [id, 299000])
  await asUser(db, mentor, async tx => {
    assert.deepEqual((await tx.query('select * from website_cashflow_amounts')).rows, [])
    assert.equal((await tx.query('delete from website_cashflow_amounts')).affectedRows, 0)
  })
  await assert.rejects(asUser(db, mentor, tx => tx.query(insert, [crypto.randomUUID(), 100])), /row-level security/)
  await assert.rejects(asUser(db, owner, tx => tx.query(insert, [id, 100])), /duplicate key/)
  await assert.rejects(asUser(db, owner, tx => tx.query(insert, [crypto.randomUUID(), 0])), /check constraint/)
})

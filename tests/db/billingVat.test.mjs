import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { freshDb, makeUser, actAs, migrationFiles } from './harness.mjs'

test('billings entered with VAT before the column existed get their VAT back from the note', async () => {
  const db = await freshDb({ upTo: '0039_email_person_matching.sql' })
  await actAs(db, await makeUser(db, { role: 'admin', business: true }))
  const { rows: [c] } = await db.query(`insert into customers(full_name,phone,tv_username,discord_username,plan,period,subscription_start_date,subscription_end_date,mentor,access)
    values('לקוח בדיקה','0500000000','tv','dc','basic','monthly',current_date,current_date+30,'-','-') returning id`)
  const add = (amount, note) => db.query(`insert into customer_billings(customer_id,amount,billing_month,billing_note,plan_cost) values($1,$2,'2026-12-01',$3,0)`, [c.id, amount, note])
  await add(650, 'hyp - תשלומים בלי מימונית · הוזן 767 ₪ כולל מע״מ, נוכה מע״מ 18%')
  await add(1949.15, 'הוזן 2,300 ₪ כולל מע״מ, נוכה מע״מ 18%')
  await add(500, 'העברה בנקאית')
  const latest = (await migrationFiles()).find(f => f >= '0040')
  const sql = await readFile(new URL('../../supabase/migrations/' + latest, import.meta.url), 'utf8')
  await db.exec(sql)
  await db.exec(sql) // safe to run twice
  const rows = (await db.query('select amount::float8 a, vat_amount::float8 v, billing_note n from customer_billings order by amount')).rows
  assert.deepEqual(rows, [
    { a: 500, v: 0, n: 'העברה בנקאית' },
    { a: 650, v: 117, n: 'hyp - תשלומים בלי מימונית' },
    { a: 1949.15, v: 350.85, n: null },
  ])
})

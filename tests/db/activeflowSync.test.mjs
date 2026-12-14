import { test } from 'node:test'
import assert from 'node:assert/strict'
import { asUser, freshDb, makeUser } from './harness.mjs'

const lead = 'select public.upsert_activeflow_lead($1,$2,$3,$4,$5,$6) as result'

test('adopts a manual lead by normalized phone and preserves locally managed fields', async () => {
  const db = await freshDb()
  try {
    const { rows: [manual] } = await db.query(`
      insert into public.leads(full_name,phone,source,note,follow_up,follow_up_at,status,trial_week_expiry,trial_outcome)
      values ('לקוח בדיקה','050-555-0123','ידני','הערה','מעקב','2026-12-20T10:00:00Z','trial_week','2026-12-30','not_purchased')
      returning id`)
    await db.query(lead, ['lead-1','שם מעודכן','+972 50 555 0123','synthetic@example.test','טופס','new'])
    await db.query(lead, ['lead-1','שם מעודכן','0505550123',null,null,'qualified'])
    const { rows } = await db.query(`
      select id, full_name, crm_status, email, source, note, follow_up, follow_up_at::text,
        status, trial_week_expiry::text, trial_outcome from public.leads`)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].id, manual.id)
    assert.equal(rows[0].crm_status, 'qualified')
    assert.equal(rows[0].email, 'synthetic@example.test')
    assert.equal(rows[0].source, 'טופס')
    assert.equal(rows[0].note, 'הערה')
    assert.equal(rows[0].follow_up, 'מעקב')
    assert.match(rows[0].follow_up_at, /^2026-12-20/)
    assert.equal(rows[0].status, 'trial_week')
    assert.match(rows[0].trial_week_expiry, /^2026-12-30/)
    assert.equal(rows[0].trial_outcome, 'not_purchased')
    const { rows: links } = await db.query("select distinct person_id from public.person_links where source_type in ('lead','crm_lead')")
    assert.equal(links.length, 1)
  } finally {
    await db.close()
  }
})

test('links CRM client status to an existing person and keeps synchronization server-only', async () => {
  const db = await freshDb()
  try {
    const business = await makeUser(db, { business: true })
    const mentor = await makeUser(db, { mentor: true })
    await db.query(lead, ['lead-2','לקוחה בדויה','0505550456','customer@example.test','אתר','converted'])
    const person = (await db.query("select person_id from public.person_links where source_type = 'crm_lead' and source_id = 'lead-2'")).rows[0].person_id
    const result = await db.query(
      'select public.upsert_activeflow_client($1,$2,$3,$4,$5) as person',
      ['client-1','050-555-0456','customer@example.test','טופס','active'],
    )
    assert.equal(result.rows[0].person, person)
    assert.equal((await db.query('select count(*)::int as n from public.customers')).rows[0].n, 0)
    await assert.rejects(asUser(db, business, tx => tx.query(lead, ['bad','טסט',null,null,null,null])), /permission denied/)
    await asUser(db, mentor, async tx => {
      assert.equal((await tx.query('select crm_id from public.activeflow_clients')).rows.length, 0)
      assert.equal((await tx.query('select id from public.crm_sync_runs')).rows.length, 0)
    })
  } finally {
    await db.close()
  }
})

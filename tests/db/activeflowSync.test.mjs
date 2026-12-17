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

test('paid CRM clients link to the existing customer without creating a lead or subscription', async () => {
  const db = await freshDb()
  try {
    const business = await makeUser(db, { business: true })
    const { rows: [person] } = await db.query(`select public.link_person_source(
      'customer','fixture-indicator','לקוח בדיקה','0505550456','correct@example.test') as id`)
    const write = "select public.apply_activeflow_paid_clients($1::jsonb) as counts"
    const payload = JSON.stringify([{
      crm_id: 'paid-fixture', full_name: 'לקוח בדיקה', phone: '+972505550456',
      email: 'correct@example.test', purchased_products: ['סווינג פרונטלי', 'סווינג פרונטלי'],
    }])
    assert.equal((await db.query(write, [payload])).rows[0].counts.clients_linked, 1)
    assert.equal((await db.query(write, [payload])).rows[0].counts.added, 0)
    const client = (await db.query('select person_id, purchased_products, paid_purchase_verified from activeflow_clients')).rows[0]
    assert.deepEqual(client, { person_id: person.id, purchased_products: ['סווינג פרונטלי'], paid_purchase_verified: true })
    const counts = (await db.query('select (select count(*)::int from leads) as leads, (select count(*)::int from customers) as customers, (select count(*)::int from people) as people')).rows[0]
    assert.deepEqual(counts, { leads: 0, customers: 0, people: 1 })
    assert.equal((await db.query("select has_function_privilege('service_role','public.apply_activeflow_page(text,jsonb)','execute') as allowed")).rows[0].allowed, false)
    await assert.rejects(asUser(db, business, tx => tx.query(write, [payload])), /permission denied/)
  } finally {
    await db.close()
  }
})

test('verified closed deals add a person and course without marking a payment or writing a lead', async () => {
  const db = await freshDb()
  try {
    const write = 'select public.apply_activeflow_verified_clients($1::jsonb) as counts'
    const won = { crm_id: 'lead:closed-fixture', full_name: 'לקוח קורס', phone: '0505550111',
      crm_status: 'closed_won', purchased_products: ['קורס סווינג פרונטלי'], evidence: 'closed_deal' }
    assert.equal((await db.query(write, [JSON.stringify([won])])).rows[0].counts.added, 1)
    assert.equal((await db.query(write, [JSON.stringify([won])])).rows[0].counts.added, 0)
    await assert.rejects(db.query(write, [JSON.stringify([{ ...won, crm_status: 'new' }])]), /invalid_client/)
    const { rows: [saved] } = await db.query(`select purchased_products,paid_purchase_verified,closed_deal_verified,
      (select count(*)::int from public.people) as people, (select count(*)::int from public.leads) as leads
      from activeflow_clients where crm_id = 'lead:closed-fixture'`)
    assert.deepEqual(saved, { purchased_products: ['קורס סווינג פרונטלי'], paid_purchase_verified: false,
      closed_deal_verified: true, people: 1, leads: 0 })
  } finally {
    await db.close()
  }
})

test('stores dated CRM evidence without replacing a manually edited track start', async () => {
  const db = await freshDb()
  try {
    const write = 'select public.apply_activeflow_customer_dates($1::jsonb)'
    const client = {
      crm_id: 'lead:dated-fixture', full_name: 'לקוחה לדוגמה', crm_status: 'closed_won', evidence: 'closed_deal',
      crm_joined_on: '2026-05-03', crm_joined_on_source: 'acquisition_date',
    }
    await db.query(write, [JSON.stringify([client])])
    await db.query(`insert into public.customer_tracks(person_id, track_id, started_on)
      select person_id, (select id from public.business_tracks where name = 'קורס נוסטרו פרונטלי'), date '2026-05-10'
      from public.activeflow_clients where crm_id = 'lead:dated-fixture'`)
    await db.query(write, [JSON.stringify([{ ...client, crm_joined_on: '2026-04-29', crm_joined_on_source: 'status_change' }])])
    await db.query(write, [JSON.stringify([{ ...client, crm_joined_on: null, crm_joined_on_source: null }])])
    const { rows: [saved] } = await db.query(`
      select a.crm_joined_on::text, a.crm_joined_on_source, t.started_on::text
      from public.activeflow_clients a join public.customer_tracks t on t.person_id = a.person_id
      where a.crm_id = 'lead:dated-fixture'`)
    assert.deepEqual(saved, { crm_joined_on: '2026-04-29', crm_joined_on_source: 'status_change', started_on: '2026-05-10' })
    const business = await makeUser(db, { business: true })
    await assert.rejects(asUser(db, business, tx => tx.query(write, [JSON.stringify([client])])), /permission denied/)
  } finally {
    await db.close()
  }
})

import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { freshDb, makeUser, actAs } from './harness.mjs'

let db
before(async () => {
  db = await freshDb()
  await actAs(db, await makeUser(db, { role: 'admin', business: true }))
})

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
const addCustomer = (name, phone, email = null) => one(
  `insert into customers(full_name,phone,email,tv_username,discord_username,plan,period,subscription_start_date,subscription_end_date,mentor,access)
   values($1,$2,$3,'tv','dc','basic','monthly',current_date,current_date+30,'-','-') returning id`, [name, phone, email])
const linkWebsite = records => db.query('select link_website_records($1::jsonb)', [JSON.stringify(records)])
const linkOf = (type, id) => one('select * from person_links where source_type=$1 and source_id=$2', [type, String(id)])

test('a record with a different phone links to the one person with the same email', async () => {
  const c = await addCustomer('מאיה רז', '050-100 2000', 'Maya.Raz@Example.test')
  await linkWebsite([{ type: 'website_order', id: 'email-1', name: 'מאיה', phone: '052-999 8888', email: ' maya.raz@example.test ' }])
  const link = await linkOf('website_order', 'email-1')
  assert.equal(link.person_id, (await linkOf('customer', c.id)).person_id)
  assert.equal(link.method, 'auto')
})

test('a record without a phone links by email too', async () => {
  const c = await addCustomer('דן שחר', '050-300 4000', 'dan@example.test')
  await linkWebsite([{ type: 'website_trial', id: 'email-2', name: 'דן שחר', phone: null, email: 'DAN@example.test' }])
  assert.equal((await linkOf('website_trial', 'email-2')).person_id, (await linkOf('customer', c.id)).person_id)
})

test('an email shared by several people creates a new person with suggestions instead of linking', async () => {
  // Two existing cards that already share an email (e.g. created before email matching existed).
  const pa = (await one(`insert into people(full_name,email) values('רות לב','family@example.test') returning id`)).id
  const pb = (await one(`insert into people(full_name,email) values('עמית לב','Family@example.test') returning id`)).id
  await linkWebsite([{ type: 'website_order', id: 'email-3', name: 'נוי לב', phone: '052-111 0000', email: 'family@example.test' }])
  const link = await linkOf('website_order', 'email-3')
  assert.equal(link.method, 'new')
  const suggested = (await db.query(`select candidate_person_id c from person_match_suggestions where source_type='website_order' and source_id='email-3'`)).rows.map(r => r.c)
  assert.deepEqual(suggested.sort(), [pa, pb].sort())
})

test('a rejected email link is not re-created', async () => {
  const c = await addCustomer('שי טל', '050-900 1000', 'shai@example.test')
  const person = (await linkOf('customer', c.id)).person_id
  await linkWebsite([{ type: 'website_order', id: 'email-4', name: 'שי טל', phone: '052-222 3333', email: 'shai@example.test' }])
  const auto = await linkOf('website_order', 'email-4')
  assert.equal(auto.person_id, person)
  await db.query('select reject_person_link($1)', [auto.id])
  assert.notEqual((await linkOf('website_order', 'email-4')).person_id, person)
})

test('phone and first name still win over email', async () => {
  const byPhone = await addCustomer('ליאור כץ', '050-444 5555', null)
  await addCustomer('אחר', '050-666 7777', 'lior@example.test')
  await linkWebsite([{ type: 'website_order', id: 'email-5', name: 'ליאור כץ', phone: '0504445555', email: 'lior@example.test' }])
  assert.equal((await linkOf('website_order', 'email-5')).person_id, (await linkOf('customer', byPhone.id)).person_id)
})

test('existing duplicate cards that share an email get a merge suggestion, not a merge', async () => {
  const fresh = await freshDb({ upTo: '0038_activeflow_closed_customers.sql' })
  await actAs(fresh, await makeUser(fresh, { role: 'admin', business: true }))
  const add = (name, phone, email) => fresh.query(
    `insert into customers(full_name,phone,email,tv_username,discord_username,plan,period,subscription_start_date,subscription_end_date,mentor,access)
     values($1,$2,$3,'tv','dc','basic','monthly',current_date,current_date+30,'-','-')`, [name, phone, email])
  await add('אורי בן', '050-123 1231', 'uri@example.test')
  await add('אורי בן', '052-321 3213', 'URI@example.test')
  assert.equal((await fresh.query('select count(*)::int n from people')).rows[0].n, 2)
  const file = (await import('./harness.mjs')).migrationFiles
  const latest = (await file()).filter(f => f >= '0039').at(0)
  await fresh.exec(await readFile(new URL('../../supabase/migrations/' + latest, import.meta.url), 'utf8'))
  assert.equal((await fresh.query('select count(*)::int n from people')).rows[0].n, 2)
  assert.equal((await fresh.query('select count(*)::int n from person_match_suggestions where resolved_at is null')).rows[0].n, 1)
})

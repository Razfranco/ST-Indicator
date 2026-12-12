import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { freshDb, makeUser, asUser, actAs } from './harness.mjs'

let db, owner, mentor
before(async () => {
  db = await freshDb()
  owner = await makeUser(db, { role: 'admin', business: true, mentor: true })
  mentor = await makeUser(db, { mentor: true, approved: false })
  await actAs(db, owner)
})

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
const addLead = (name, phone) => one(`insert into leads(full_name,phone,source,status) values($1,$2,'test','relevant') returning id`, [name, phone])
const addCustomer = (name, phone, email = null) => one(
  `insert into customers(full_name,phone,email,tv_username,discord_username,plan,period,subscription_start_date,subscription_end_date,mentor,access)
   values($1,$2,$3,'tv','dc','basic','monthly',current_date,current_date+30,'-','-') returning id`, [name, phone, email])
const linkOf = (type, id) => one(`select * from person_links where source_type=$1 and source_id=$2`, [type, String(id)])

test('phone and first-name keys normalize Israeli formats and Hebrew names', async () => {
  const keys = await db.query(`select person_phone_key(x) k from unnest(array['050-123 4567','+972 50 1234567','972501234567','0501234567','',null,'12']) x`)
  assert.deepEqual(keys.rows.map(r => r.k), ['0501234567', '0501234567', '0501234567', '0501234567', null, null, null])
  const names = await db.query(`select person_first_name_key(x) k from unnest(array['  דָּנִי כהן','דני-אל לוי','Danny Cohen','"משה" רבנו']) x`)
  assert.deepEqual(names.rows.map(r => r.k), ['דני', 'דני', 'danny', 'משה'])
})

test('same phone and first name auto-links to one person, pending review', async () => {
  const lead = await addLead('אבי לוי', '052-111 2222')
  const customer = await addCustomer('אבי לוי', '+972521112222')
  const a = await linkOf('lead', lead.id), b = await linkOf('customer', customer.id)
  assert.equal(a.person_id, b.person_id)
  assert.equal(a.method, 'new')
  assert.equal(b.method, 'auto')
  assert.equal(b.reviewed_at, null)
})

test('same phone with a different first name creates a separate person and a suggestion', async () => {
  const parent = await addCustomer('רונית כהן', '053-333 4444')
  const child = await addLead('יואב כהן', '0533334444')
  const p = await linkOf('customer', parent.id), c = await linkOf('lead', child.id)
  assert.notEqual(p.person_id, c.person_id)
  const s = await one(`select * from person_match_suggestions where source_type='lead' and source_id=$1`, [String(child.id)])
  assert.equal(s.candidate_person_id, p.person_id)
})

test('a rejected auto-link is never re-created by later updates', async () => {
  await addLead('נועה בר', '054-555 6666')
  const second = await addCustomer('נועה בר', '0545556666')
  const auto = await linkOf('customer', second.id)
  assert.equal(auto.method, 'auto')
  const rejectedPerson = auto.person_id
  await db.query('select reject_person_link($1)', [auto.id])
  const after = await linkOf('customer', second.id)
  assert.notEqual(after.person_id, rejectedPerson)
  await db.query(`update customers set full_name='נועה בר ', phone='054-5556666' where id=$1`, [second.id])
  assert.equal((await linkOf('customer', second.id)).person_id, after.person_id)
})

test('manual link moves a record to a chosen person and merge folds two people together', async () => {
  const x = await addLead('גיל אור', '055-777 8888')
  const y = await addCustomer('גילי אור', '056-999 0000')
  const px = (await linkOf('lead', x.id)).person_id
  await db.query(`select link_person_manually('customer',$1,$2)`, [String(y.id), px])
  const moved = await linkOf('customer', y.id)
  assert.equal(moved.person_id, px)
  assert.equal(moved.method, 'manual')
  const z = await addLead('שירן טל', '057-121 2121')
  const pz = (await linkOf('lead', z.id)).person_id
  await db.query('select merge_people($1,$2)', [px, pz])
  assert.equal((await linkOf('lead', z.id)).person_id, px)
  assert.equal((await one('select count(*)::int n from people where id=$1', [pz])).n, 0)
})

test('website orders and trials link through the same rules', async () => {
  const c = await addCustomer('עומר נחום', '058-343 4343')
  await db.query(`select link_website_records($1::jsonb)`, [JSON.stringify([
    { type: 'website_order', id: 'order-1', name: 'עומר נחום', phone: '+972583434343', email: 'o@example.com' },
    { type: 'website_trial', id: 'trial-1', name: 'עומר נחום', phone: '0583434343', email: null },
  ])])
  const person = (await linkOf('customer', c.id)).person_id
  assert.equal((await linkOf('website_order', 'order-1')).person_id, person)
  assert.equal((await linkOf('website_trial', 'trial-1')).person_id, person)
})

test('initial matching links records that existed before the migration', async () => {
  const fresh = await freshDb({ upTo: '0029_trial_outcome.sql' })
  await fresh.query(`insert into leads(full_name,phone,source,status) values('תמר שקד','050-000 1111','x','relevant')`)
  await fresh.query(`insert into students(display_name,phone) values('תמר שקד','0500001111'),('אלון גל',null)`)
  const { readFile } = await import('node:fs/promises')
  for (const f of ['0030_people_profiles.sql']) await fresh.exec(await readFile(new URL('../../supabase/migrations/' + f, import.meta.url), 'utf8'))
  const summary = (await fresh.query('select run_initial_person_matching() s')).rows[0].s
  assert.equal(summary.linked_records, 3)
  assert.equal(summary.auto_links, 1)
  assert.equal((await fresh.query('select count(*)::int n from people')).rows[0].n, 2)
})

test('people data is visible to business admins only', async () => {
  const hidden = await asUser(db, mentor, tx => tx.query('select count(*)::int n from people'))
  assert.equal(hidden.rows[0].n, 0)
  await assert.rejects(asUser(db, mentor, tx => tx.query(`select link_person_manually('lead','x',gen_random_uuid())`)), /forbidden/)
  const own = await asUser(db, owner, tx => tx.query('select count(*)::int n from people'))
  assert(own.rows[0].n > 0)
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { freshDb, makeUser } from './harness.mjs'

test('the worker sends one push per due lead follow-up to eligible devices', async (t) => {
  const db = await freshDb()
  t.after(() => db.close())
  const workerKey = '0'.repeat(64)
  const businessUser = await makeUser(db, { business: true })
  const optedOut = await makeUser(db, { business: true })
  const mentor = await makeUser(db, { mentor: true })

  await db.query(`
    insert into mentoring_notification_worker(key_hash)
    values (encode(sha256(convert_to($1, 'UTF8')), 'hex'))
  `, [workerKey])
  await db.query(`
    insert into mentoring_push_subscriptions(user_id, endpoint, p256dh, auth)
    select id, 'https://fcm.googleapis.com/test/' || id, '', ''
    from profiles where id in ($1, $2, $3)
  `, [businessUser, optedOut, mentor])
  await db.query(`
    insert into notification_preferences(user_id, push_enabled, emails)
    values ($1, false, array[]::text[])
  `, [optedOut])

  const { rows: [lead] } = await db.query(`
    insert into leads(full_name, phone, source, follow_up_at)
    values ('Due lead', '000', 'test', now() - interval '10 minutes')
    returning id
  `)
  await db.exec(`
    insert into leads(full_name, phone, source, follow_up_at, status, handled) values
      ('Future', '000', 'test', now() + interval '1 minute', 'relevant', false),
      ('Handled', '000', 'test', now(), 'relevant', true),
      ('Irrelevant', '000', 'test', now(), 'not_relevant', false),
      ('In trial', '000', 'test', now(), 'trial_week', false),
      ('Over a day old', '000', 'test', now() - interval '25 hours', 'relevant', false),
      ('Unscheduled', '000', 'test', null, 'relevant', false);
    update notification_global_settings set push_enabled = false;
  `)

  async function claim(token = crypto.randomUUID()) {
    const { rows: [row] } = await db.query(
      'select claim_platform_notifications($1, $2, null) as deliveries', [workerKey, token],
    )
    return row.deliveries
  }

  assert.deepEqual(await claim(), [])
  await db.exec('update notification_global_settings set push_enabled = true')
  const token = crypto.randomUUID()
  const first = await claim(token)
  assert.equal(first.length, 1)
  assert.equal(first[0].channel, 'push')
  assert.equal(first[0].path, '/business/leads?focus=' + lead.id)
  assert.equal(first[0].subscription.endpoint, 'https://fcm.googleapis.com/test/' + businessUser)
  assert.deepEqual(await claim(), [])
  await db.query('select finish_platform_notification($1, $2, $3, true)', [workerKey, first[0].id, token])
  assert.deepEqual(await claim(), [])

  await db.query("update leads set follow_up_at = now() + interval '1 hour' where id = $1", [lead.id])
  assert.deepEqual(await claim(), [])
  const { rows: [previous] } = await db.query('select resolved from platform_notification_events where id = $1', [first[0].alertId])
  assert.equal(previous.resolved, true)

  await db.query('update leads set follow_up_at = now() where id = $1', [lead.id])
  const rescheduled = await claim()
  assert.equal(rescheduled.length, 1)
  assert.equal(rescheduled[0].meetingId, lead.id)
  assert.notEqual(rescheduled[0].alertId, first[0].alertId)
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { freshDb, makeUser } from './harness.mjs'

test('a new confirmed course order queues one business Push per enabled device', async (t) => {
  const db = await freshDb()
  t.after(() => db.close())
  const workerKey = '0'.repeat(64)
  const buyerManager = await makeUser(db, { business: true })
  const optedOut = await makeUser(db, { business: true })
  const mentor = await makeUser(db, { mentor: true })
  const { rows: [{ now, old }] } = await db.query(`
    select now() as now, now() - interval '1 hour' as old
  `)

  await db.query(`
    insert into mentoring_notification_worker(key_hash)
    values (encode(sha256(convert_to($1, 'UTF8')), 'hex'))
  `, [workerKey])
  await db.query(`
    insert into mentoring_push_subscriptions(user_id, endpoint, p256dh, auth)
    select profiles.id, 'https://fcm.googleapis.com/test/' || profiles.id || '/' || device, '', ''
    from profiles
    cross join generate_series(1, 2) as device
    where profiles.id in ($1, $2, $3)
  `, [buyerManager, optedOut, mentor])
  await db.query(`
    insert into notification_preferences(user_id, push_enabled, emails)
    values ($1, false, array[]::text[])
  `, [optedOut])
  await db.exec('update notification_global_settings set push_enabled = false')

  const purchase = { id: crypto.randomUUID(), paidAt: now, orderNumber: 123 }
  const olderPurchase = { ...purchase, id: crypto.randomUUID(), paidAt: old }
  const purchases = [purchase, purchase, olderPurchase]

  async function claim(token = crypto.randomUUID(), orders = purchases) {
    return db.transaction(async (tx) => {
      await tx.exec('set local role anon')
      const { rows: [{ deliveries }] } = await tx.query(
        'select claim_platform_notifications($1, $2, null, $3::jsonb) as deliveries',
        [workerKey, token, orders === null ? null : JSON.stringify(orders)],
      )
      return deliveries
    })
  }

  await assert.rejects(
    db.query('select claim_platform_notifications($1, $2, null, $3::jsonb)', [
      'incorrect', crypto.randomUUID(), JSON.stringify([purchase]),
    ]),
    /unauthorized/,
  )
  assert.deepEqual(await claim(), [])
  await db.exec('update notification_global_settings set push_enabled = true')
  const token = crypto.randomUUID()
  const deliveries = await claim(token, null)
  assert.equal(deliveries.length, 2)
  assert.deepEqual(
    deliveries.map(d => d.subscription.endpoint.split('/').at(-1)).sort(),
    ['1', '2'],
  )
  for (const delivery of deliveries) {
    assert.equal(delivery.channel, 'push')
    assert.equal(delivery.meetingId, purchase.id)
    assert.equal(delivery.path, '/business/orders/' + purchase.id)
    assert.match(delivery.subscription.endpoint, new RegExp('/' + buyerManager + '/'))
  }
  assert.deepEqual(await claim(), [])
  for (const delivery of deliveries) {
    await db.query('select finish_platform_notification($1, $2, $3, true)', [workerKey, delivery.id, token])
  }
  assert.deepEqual(await claim(), [])
  const { rows: [event] } = await db.query(`
    select count(*) from platform_notification_events where kind = 'website_course_purchase'
  `)
  assert.equal(Number(event.count), 1)
})

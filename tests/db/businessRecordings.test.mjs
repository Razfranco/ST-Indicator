import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import test from 'node:test'
import { actAs, asUser, freshDb, makeUser } from './harness.mjs'

test('business recordings enforce owner access and use only the platform worker', async () => {
  const db = await freshDb()
  try {
    const owner = await makeUser(db, { business: true })
    const other = await makeUser(db, { business: true })
    const mentor = await makeUser(db, { mentor: true })
    const oldKey = 'a'.repeat(64)
    const platformKey = 'b'.repeat(64)
    const hash = key => createHash('sha256').update(key).digest('hex')
    await db.query('insert into public.mentoring_ai_worker_key(key_hash,platform_key_hash) values ($1,$2)', [hash(oldKey), hash(platformKey)])
    const id = randomUUID()
    const upload = "select public.create_business_recording($1,'תכנון רבעוני','דיון בתקציב','מה אושר?','webm',1234,$2) as path"
    await actAs(db, mentor)
    await assert.rejects(db.query(upload, [id, true]), /not_found/)
    await actAs(db, owner)
    await assert.rejects(db.query(upload, [id, false]), /consent_required/)
    const { rows: [{ path }] } = await db.query(upload, [id, true])
    assert.equal(path, `${owner}/${id}.webm`)
    assert.equal((await db.query(upload, [id, true])).rows[0].path, path)
    const url = `https://project.supabase.co/storage/v1/object/sign/business-meeting-recordings/${path}?token=example`
    const enqueue = 'select public.enqueue_business_recording($1,$2)'
    await assert.rejects(db.query(enqueue, [id, url]), /audio_invalid/)
    await db.query("insert into storage.objects(bucket_id,name) values ('business-meeting-recordings',$1)", [path])
    await asUser(db, other, async tx => {
      assert.equal((await tx.query('select id from public.business_meeting_recordings where id=$1', [id])).rows.length, 0)
      assert.equal((await tx.query('select id from storage.objects where name=$1', [path])).rows.length, 0)
    })
    await actAs(db, other)
    await assert.rejects(db.query(enqueue, [id, url]), /not_found/)
    await actAs(db, owner)
    await db.query(enqueue, [id, url])
    assert.equal((await db.query('select public.mentoring_ai_worker_authorized($1) as valid', [oldKey])).rows[0].valid, true)
    const claim = 'select public.claim_business_recording($1,$2) as recording'
    const token = randomUUID()
    await assert.rejects(db.query(claim, [oldKey, token]), /unauthorized/)
    assert.equal((await db.query(claim, [platformKey, token])).rows[0].recording.status, 'transcribing')
    assert.equal((await db.query(claim, [platformKey, randomUUID()])).rows[0].recording, null)
    const finish = 'select public.finish_business_recording($1,$2,$3,$4,$5) as accepted'
    assert.equal((await db.query(finish, [platformKey, id, randomUUID(), 'טקסט', null])).rows[0].accepted, false)
    assert.equal((await db.query(finish, [platformKey, id, token, 'התוכנית אושרה', null])).rows[0].accepted, true)
    const next = randomUUID()
    assert.equal((await db.query(claim, [platformKey, next])).rows[0].recording.summary_focus, 'מה אושר?')
    const summary = { overview: 'התוכנית אושרה' }
    assert.equal((await db.query(finish, [platformKey, id, next, null, summary])).rows[0].accepted, true)
    await asUser(db, owner, async tx => {
      const { rows: [recording] } = await tx.query('select status,summary from public.business_meeting_recordings where id=$1', [id])
      assert.equal(recording.status, 'completed')
      assert.deepEqual(recording.summary, summary)
    })
    await assert.rejects(asUser(db, owner, tx => tx.query('select recording_url from public.business_meeting_recordings')), /permission denied/)
  } finally {
    await db.close()
  }
})

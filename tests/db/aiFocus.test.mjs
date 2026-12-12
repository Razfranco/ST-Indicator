import test from 'node:test'
import assert from 'node:assert/strict'
import { freshDb, makeUser } from './harness.mjs'

test('ai runs snapshot the meeting focus at creation and stamp phase times', async () => {
  const db = await freshDb()
  const one = async (sql, p) => (await db.query(sql, p)).rows[0]
  const mentor = await makeUser(db, { mentor: true })
  const s = await one(`insert into students(display_name) values('תלמיד') returning id`)
  const meeting = await one(
    `insert into mentorship_meetings(student_id,mentor_user_id,starts_at,channel,status,consent_given,summary_focus)
     values($1,$2,now(),'google_meet','completed',true,'  האם סוכם יעד חודשי?  ') returning id`, [s.id, mentor])
  const run = await one(
    `insert into meeting_ai_runs(id,meeting_id,created_by,instructions_snapshot,examples_snapshot,settings_version,style_ready)
     values(gen_random_uuid(),$1,$2,'i','e',now(),true) returning id, focus_snapshot, transcribed_at, summarized_at`, [meeting.id, mentor])
  assert.equal(run.focus_snapshot, 'האם סוכם יעד חודשי?')
  assert.equal(run.transcribed_at, null)

  // שינוי מאוחר של הדגשים לא משנה עיבוד קיים
  await db.query(`update mentorship_meetings set summary_focus='אחר' where id=$1`, [meeting.id])
  await db.query(`update meeting_ai_runs set transcript_text='טקסט', status='transcribed' where id=$1`, [run.id])
  let r = await one('select focus_snapshot, transcribed_at, summarized_at from meeting_ai_runs where id=$1', [run.id])
  assert.equal(r.focus_snapshot, 'האם סוכם יעד חודשי?')
  assert.ok(r.transcribed_at)
  assert.equal(r.summarized_at, null)

  await db.query(`update meeting_ai_runs set status='completed', summary='{}' where id=$1`, [run.id])
  r = await one('select summarized_at from meeting_ai_runs where id=$1', [run.id])
  assert.ok(r.summarized_at)
})

test('an empty focus is stored as null', async () => {
  const db = await freshDb()
  const one = async (sql, p) => (await db.query(sql, p)).rows[0]
  const mentor = await makeUser(db, { mentor: true })
  const s = await one(`insert into students(display_name) values('ת') returning id`)
  const meeting = await one(
    `insert into mentorship_meetings(student_id,mentor_user_id,starts_at,channel,consent_given,summary_focus)
     values($1,$2,now(),'other',true,'   ') returning id`, [s.id, mentor])
  const run = await one(
    `insert into meeting_ai_runs(id,meeting_id,created_by,instructions_snapshot,examples_snapshot,settings_version,style_ready)
     values(gen_random_uuid(),$1,$2,'i','e',now(),true) returning focus_snapshot`, [meeting.id, mentor])
  assert.equal(run.focus_snapshot, null)
})

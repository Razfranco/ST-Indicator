import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { freshDb, makeUser, asUser, actAs } from './harness.mjs'

let db, admin, mentorA, mentorB
const one = async (sql, params) => (await db.query(sql, params)).rows[0]
before(async () => {
  db = await freshDb()
  admin = await makeUser(db, { role: 'admin', business: true, mentor: true })
  mentorA = await makeUser(db, { mentor: true, approved: false })
  mentorB = await makeUser(db, { mentor: true, approved: false })
  await actAs(db, admin)
})

async function studentWithMeetings(name) {
  const s = await one(`insert into students(display_name) values($1) returning id`, [name])
  await db.query('insert into mentor_assignments(student_id,mentor_user_id) values($1,$2)', [s.id, mentorA])
  const past = await one(`insert into mentorship_meetings(student_id,mentor_user_id,starts_at,channel,status,consent_given) values($1,$2,now()-interval '7 days','google_meet','completed',true) returning id`, [s.id, mentorA])
  const future = await one(`insert into mentorship_meetings(student_id,mentor_user_id,starts_at,channel,status) values($1,$2,now()+interval '7 days','google_meet','scheduled') returning id`, [s.id, mentorA])
  return { student: s.id, past: past.id, future: future.id }
}
const sees = (user, sql, params) => asUser(db, user, async tx => (await tx.query(sql, params)).rows.length)

test('after a transfer the new mentor sees the full history and the old mentor loses access', async () => {
  const { student, past, future } = await studentWithMeetings('תלמיד העברה')
  assert.equal(await sees(mentorA, 'select 1 from students where id=$1', [student]), 1)
  assert.equal(await sees(mentorB, 'select 1 from mentorship_meetings where id=$1', [past]), 0)

  await db.query(`select transfer_student($1,$2,'move')`, [student, mentorB])

  assert.equal(await sees(mentorA, 'select 1 from students where id=$1', [student]), 0)
  assert.equal(await sees(mentorA, 'select 1 from mentorship_meetings where student_id=$1', [student]), 0)
  assert.equal(await asUser(db, mentorA, async tx => (await tx.query('select can_access_mentoring_meeting($1) ok', [past])).rows[0].ok), false)
  assert.equal(await sees(mentorB, 'select 1 from mentorship_meetings where student_id=$1', [student]), 2)
  assert.equal(await asUser(db, mentorB, async tx => (await tx.query('select can_access_mentoring_meeting($1) ok', [past])).rows[0].ok), true)
  assert.equal((await one('select mentor_user_id from mentorship_meetings where id=$1', [future])).mentor_user_id, mentorB)
  assert.equal((await one('select mentor_user_id from mentorship_meetings where id=$1', [past])).mentor_user_id, mentorA)
})

test('a transfer can cancel the future meetings instead of moving them', async () => {
  const { student, future } = await studentWithMeetings('תלמיד ביטול')
  await db.query(`select transfer_student($1,$2,'cancel')`, [student, mentorB])
  const m = await one('select status, mentor_user_id from mentorship_meetings where id=$1', [future])
  assert.equal(m.status, 'cancelled')
})

test('only an admin can transfer, and only to a mentor', async () => {
  const { student } = await studentWithMeetings('תלמיד הרשאות')
  await assert.rejects(asUser(db, mentorA, tx => tx.query(`select transfer_student($1,$2,'move')`, [student, mentorB])), /forbidden/)
  const plain = await makeUser(db)
  await assert.rejects(db.query(`select transfer_student($1,$2,'move')`, [student, plain]), /not_a_mentor/)
})

test('a mentor can schedule meetings only for actively assigned students', async () => {
  const { student } = await studentWithMeetings('תלמיד פגישה')
  const stranger = await one(`insert into students(display_name) values('לא משויך') returning id`)
  await asUser(db, mentorA, async tx => {
    await tx.query(`insert into mentorship_meetings(student_id,mentor_user_id,starts_at,channel) values($1,$2,now(),'other')`, [student, mentorA])
    await assert.rejects(tx.query(`insert into mentorship_meetings(student_id,mentor_user_id,starts_at,channel) values($1,$2,now(),'other')`, [stranger.id, mentorA]), /policy|violates/)
  })
})

test('meetings carry a free-text summary focus', async () => {
  const { past } = await studentWithMeetings('תלמיד דגשים')
  await db.query(`update mentorship_meetings set summary_focus='לוודא שמופיע יחס סיכוי-סיכון' where id=$1`, [past])
  assert.match((await one('select summary_focus from mentorship_meetings where id=$1', [past])).summary_focus, /סיכון/)
})

import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { freshDb, makeUser, asUser, actAs } from './harness.mjs'

let db, admin, lecturer, otherLecturer
const one = async (sql, params) => (await db.query(sql, params)).rows[0]
before(async () => {
  db = await freshDb()
  admin = await makeUser(db, { role: 'admin', business: true, mentor: true })
  lecturer = await makeUser(db, { mentor: true, approved: false })
  otherLecturer = await makeUser(db, { mentor: true, approved: false })
  await actAs(db, admin)
})
const cohort = (by, type = 'swing') => one(
  `insert into course_cohorts(course_type,name,starts_on,lecturer_user_id) values($1,'מחזור בדיקה',current_date,$2) returning id`, [type, by])
const student = name => one(`insert into students(display_name,phone) values($1,null) returning id`, [name])
const activeMentors = async s => (await db.query(
  `select mentor_user_id from mentor_assignments where student_id=$1 and active and (valid_to is null or valid_to>=current_date)`, [s])).rows.map(r => r.mentor_user_id)

test('enrolling a student without a mentor assigns the lecturer as personal mentor', async () => {
  const c = await cohort(lecturer), s = await student('תלמיד א')
  await db.query('insert into course_enrollments(cohort_id,student_id) values($1,$2)', [c.id, s.id])
  assert.deepEqual(await activeMentors(s.id), [lecturer])
})

test('an existing active mentor is kept; the admin decides on a transfer', async () => {
  const s = await student('תלמיד ב')
  await db.query('insert into mentor_assignments(student_id,mentor_user_id) values($1,$2)', [s.id, otherLecturer])
  const c = await cohort(lecturer)
  await db.query('insert into course_enrollments(cohort_id,student_id) values($1,$2)', [c.id, s.id])
  assert.deepEqual(await activeMentors(s.id), [otherLecturer])
})

test('course types are limited to swing and day trading, with no money fields', async () => {
  await assert.rejects(cohort(lecturer, 'digital'), /check/)
  const cols = (await db.query(`select column_name from information_schema.columns where table_name in ('course_cohorts','course_enrollments','course_sessions','session_attendance')`)).rows.map(r => r.column_name)
  assert(!cols.some(c => /price|amount|paid|payment/.test(c)), cols.join())
})

test('a lecturer sees only their own cohorts and records attendance only for them', async () => {
  const mine = await cohort(lecturer), theirs = await cohort(otherLecturer)
  const s = await student('תלמיד ג')
  const e = await one('insert into course_enrollments(cohort_id,student_id) values($1,$2) returning id', [mine.id, s.id])
  const e2 = await one('insert into course_enrollments(cohort_id,student_id) values($1,$2) returning id', [theirs.id, s.id])
  const visible = await asUser(db, lecturer, tx => tx.query('select id from course_cohorts'))
  assert(visible.rows.some(r => r.id === mine.id))
  assert(!visible.rows.some(r => r.id === theirs.id))
  await asUser(db, lecturer, async tx => {
    const session = (await tx.query(`insert into course_sessions(cohort_id,starts_at,topic,lecturer_user_id) values($1,now(),'מפגש 1',$2) returning id`, [mine.id, lecturer])).rows[0]
    await tx.query('insert into session_attendance(session_id,enrollment_id,present) values($1,$2,true)', [session.id, e.id])
    await assert.rejects(tx.query('insert into session_attendance(session_id,enrollment_id,present) values($1,$2,true)', [session.id, e2.id]), /cohort|policy|violates/)
  })
  await assert.rejects(asUser(db, lecturer, tx =>
    tx.query(`insert into course_sessions(cohort_id,starts_at,topic,lecturer_user_id) values($1,now(),'x',$2)`, [theirs.id, lecturer])), /policy|violates/)
  await assert.rejects(asUser(db, lecturer, tx =>
    tx.query(`insert into course_cohorts(course_type,name,starts_on,lecturer_user_id) values('swing','x',current_date,$1)`, [lecturer])), /policy|violates/)
})

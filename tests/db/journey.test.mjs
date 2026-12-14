import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { freshDb, makeUser, asUser, actAs } from './harness.mjs'

let db, admin, partner, lecturer, otherLecturer
const one = async (sql, params) => (await db.query(sql, params)).rows[0]
before(async () => {
  db = await freshDb()
  admin = await makeUser(db, { role: 'admin', business: true, mentor: true })
  partner = await makeUser(db, { business: true })
  lecturer = await makeUser(db, { mentor: true, approved: false })
  otherLecturer = await makeUser(db, { mentor: true, approved: false })
  await actAs(db, admin)
})

const person = name => one(`insert into people(full_name) values($1) returning id`, [name])
const track = (name, trial = false) => one(`insert into business_tracks(name, includes_indicator_trial) values($1,$2) returning id`, [name, trial])
const cohort = by => one(`insert into course_cohorts(course_type,name,starts_on,lecturer_user_id) values('swing','מחזור',current_date,$1) returning id`, [by])
const enroll = async (c, name) => {
  const s = await one(`insert into students(display_name,phone) values($1,null) returning id`, [name])
  return one('insert into course_enrollments(cohort_id,student_id) values($1,$2) returning id', [c, s.id])
}

test('a customer track can extend only a track of the same person', async () => {
  const a = await person('דנה'), b = await person('יוסי')
  const t1 = await track('קורס דיגיטלי'), t2 = await track('קורס + אינדיקטור', true)
  const first = await one(`insert into customer_tracks(person_id,track_id,started_on) values($1,$2,'2026-01-01') returning id`, [a.id, t1.id])
  await one(`insert into customer_tracks(person_id,track_id,started_on,upgraded_from,trial_outcome) values($1,$2,'2026-03-01',$3,'purchased') returning id`, [a.id, t2.id, first.id])
  await assert.rejects(db.query(`insert into customer_tracks(person_id,track_id,started_on,upgraded_from) values($1,$2,'2026-03-01',$3)`, [b.id, t2.id, first.id]), /same person|upgraded_from/)
  await assert.rejects(db.query(`insert into customer_tracks(person_id,track_id,started_on,trial_outcome) values($1,$2,'2026-03-01','maybe')`, [a.id, t2.id]), /check/)
})

test('merging people keeps the tracks of the dropped person', async () => {
  const keep = await person('אבי'), drop = await person('אבי כפול')
  const t = await track('ליווי אישי')
  await db.query(`insert into customer_tracks(person_id,track_id,started_on) values($1,$2,current_date)`, [drop.id, t.id])
  await db.query('select merge_people($1,$2)', [keep.id, drop.id])
  const { rows } = await db.query('select person_id from customer_tracks where track_id=$1', [t.id])
  assert.deepEqual(rows.map(r => r.person_id), [keep.id])
})

test('merging people keeps an upgrade chain even when the base track was edited first', async () => {
  const keep = await person('רונית'), drop = await person('רונית כפולה')
  const t1 = await track('קורס בסיס'), t2 = await track('קורס מורחב')
  const base = await one(`insert into customer_tracks(person_id,track_id,started_on) values($1,$2,current_date) returning id`, [drop.id, t1.id])
  await db.query(`insert into customer_tracks(person_id,track_id,started_on,upgraded_from) values($1,$2,current_date,$3)`, [drop.id, t2.id, base.id])
  await db.query(`update customer_tracks set note='עודכן' where id=$1`, [base.id])
  // טבלה קטנה בייצור נסרקת ברצף: המסלול המורחב מעודכן לפני מסלול הבסיס
  await db.exec('set enable_indexscan = off; set enable_bitmapscan = off')
  try { await db.query('select merge_people($1,$2)', [keep.id, drop.id]) }
  finally { await db.exec('reset enable_indexscan; reset enable_bitmapscan') }
  const { rows } = await db.query('select distinct person_id from customer_tracks where track_id in ($1,$2)', [t1.id, t2.id])
  assert.deepEqual(rows.map(r => r.person_id), [keep.id])
})

test('a homework mark must belong to a participant of the assignment cohort', async () => {
  const c1 = await cohort(lecturer), c2 = await cohort(otherLecturer)
  const e2 = await enroll(c2.id, 'תלמיד אחר')
  const a = await one(`insert into course_assignments(cohort_id,title) values($1,'שיעור 1') returning id`, [c1.id])
  await assert.rejects(db.query(`insert into assignment_submissions(assignment_id,enrollment_id,status) values($1,$2,'submitted')`, [a.id, e2.id]), /cohort/)
})

test('a lecturer manages homework only in their own cohort', async () => {
  const mine = await cohort(lecturer), theirs = await cohort(otherLecturer)
  const e = await enroll(mine.id, 'תלמיד שלי')
  const theirA = await one(`insert into course_assignments(cohort_id,title) values($1,'של מישהו אחר') returning id`, [theirs.id])
  await asUser(db, lecturer, async tx => {
    const a = (await tx.query(`insert into course_assignments(cohort_id,title) values($1,'משימה') returning id`, [mine.id])).rows[0]
    await tx.query(`insert into assignment_submissions(assignment_id,enrollment_id,status) values($1,$2,'late')`, [a.id, e.id])
    const seen = await tx.query('select id from course_assignments where id=$1', [theirA.id])
    assert.equal(seen.rows.length, 0)
  })
  await assert.rejects(asUser(db, lecturer, tx =>
    tx.query(`insert into course_assignments(cohort_id,title) values($1,'x')`, [theirs.id])), /policy|violates/)
})

test('a lecturer cannot see tracks; a business partner reads tracks, attendance and homework', async () => {
  const p = await person('רותי'), t = await track('קורס פרונטלי')
  await db.query(`insert into customer_tracks(person_id,track_id,started_on) values($1,$2,current_date)`, [p.id, t.id])
  const c = await cohort(lecturer)
  const e = await enroll(c.id, 'רותי')
  const s = await one(`insert into course_sessions(cohort_id,starts_at,lecturer_user_id) values($1,now()-interval '1 day',$2) returning id`, [c.id, lecturer])
  await db.query('insert into session_attendance(session_id,enrollment_id,present) values($1,$2,true)', [s.id, e.id])
  const a = await one(`insert into course_assignments(cohort_id,title) values($1,'משימה') returning id`, [c.id])
  await db.query(`insert into assignment_submissions(assignment_id,enrollment_id,status) values($1,$2,'submitted')`, [a.id, e.id])

  const lecturerTracks = await asUser(db, lecturer, tx => tx.query('select id from customer_tracks'))
  assert.equal(lecturerTracks.rows.length, 0)
  await asUser(db, partner, async tx => {
    assert((await tx.query('select id from customer_tracks')).rows.length >= 1)
    assert.equal((await tx.query('select 1 from session_attendance where enrollment_id=$1', [e.id])).rows.length, 1)
    assert.equal((await tx.query('select 1 from course_enrollments where id=$1', [e.id])).rows.length, 1)
    assert.equal((await tx.query('select 1 from assignment_submissions where enrollment_id=$1', [e.id])).rows.length, 1)
    await assert.rejects(tx.query(`insert into course_assignments(cohort_id,title) values($1,'x')`, [c.id]), /policy|violates/)
  })
})

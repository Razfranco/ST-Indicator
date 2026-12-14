import { test } from 'node:test'
import assert from 'node:assert/strict'
import { attendanceStats, homeworkStats, personJourney, becameCustomer } from '../src/lib/customerJourney.ts'

const NOW = Date.parse('2026-06-15T12:00:00Z')
const session = (id, at) => ({ id, cohort_id: 'c', starts_at: at, created_at: at, topic: null, lecturer_user_id: 'l', notes: null })
const empty = { leads: [], customers: [], students: [], assignments: [], meetings: [], enrollments: [], orders: [], trials: [] }

test('attendance counts only past sessions from the join date, unmarked separately', () => {
  const sessions = [
    session('before-join', '2026-05-01T10:00:00Z'),
    session('s1', '2026-06-01T10:00:00Z'),
    session('s2', '2026-06-08T10:00:00Z'),
    session('s3-unmarked', '2026-06-10T10:00:00Z'),
    session('future', '2026-06-20T10:00:00Z'),
  ]
  const attendance = [
    { session_id: 'before-join', enrollment_id: 'e', present: true, note: null },
    { session_id: 's1', enrollment_id: 'e', present: true, note: null },
    { session_id: 's2', enrollment_id: 'e', present: false, note: null },
    { session_id: 'future', enrollment_id: 'e', present: true, note: null },
  ]
  assert.deepEqual(attendanceStats(sessions, attendance, { id: 'e', joined_on: '2026-05-20' }, NOW), { attended: 1, counted: 2, unmarked: 1 })
})

test('homework counts past-due and undated assignments; late counts as submitted', () => {
  const a = (id, due_on) => ({ id, cohort_id: 'c', title: id, due_on, notes: null, created_at: '2026-05-01', created_by: null })
  const assignments = [a('done', '2026-06-01'), a('late', '2026-06-05'), a('missing', null), a('unmarked', '2026-06-10'), a('future', '2026-07-01')]
  const s = (assignment_id, status) => ({ assignment_id, enrollment_id: 'e', status, note: null, updated_at: '', updated_by: null })
  const subs = [s('done', 'submitted'), s('late', 'late'), s('missing', 'missing'), s('future', 'submitted'), { ...s('done', 'submitted'), enrollment_id: 'other' }]
  assert.deepEqual(homeworkStats(assignments, subs, 'e', NOW), { submitted: 2, late: 1, counted: 3, unmarked: 1 })
})

test('journey runs oldest first and names an upgrade between tracks', () => {
  const digital = { id: 't1', name: 'קורס דיגיטלי', includes_indicator_trial: false }
  const combo = { id: 't2', name: 'קורס + אינדיקטור', includes_indicator_trial: true }
  const tracks = [
    { id: 'ct2', person_id: 'p', track_id: 't2', started_on: '2026-03-01', upgraded_from: 'ct1', trial_outcome: 'purchased', trial_outcome_on: '2026-03-20', note: null, track: combo },
    { id: 'ct1', person_id: 'p', track_id: 't1', started_on: '2026-02-01', upgraded_from: null, trial_outcome: null, trial_outcome_on: null, note: null, track: digital },
  ]
  const r = { ...empty, leads: [{ id: 'l', created_at: '2026-01-10T09:00:00Z', source: 'פייסבוק', status: 'relevant' }] }
  const steps = personJourney(r, tracks)
  assert.deepEqual(steps.map(s => s.kind), ['lead', 'track', 'upgrade', 'trial_outcome'])
  assert.equal(steps[2].title, 'הרחיב ממסלול קורס דיגיטלי למסלול קורס + אינדיקטור')
  assert.equal(steps[3].title, 'רכש אינדיקטור אחרי תקופת הניסיון')
})

test('became a customer only from the lead date onward', () => {
  const lead = '2026-04-10T15:00:00Z'
  const before = { ...empty, orders: [{ id: 'o', status: 'paid', paid_at: '2026-03-01T10:00:00Z', created_at: '2026-03-01T10:00:00Z', course: true }] }
  assert.equal(becameCustomer(lead, before, []), false)
  assert.equal(becameCustomer(lead, empty, [{ started_on: '2026-04-10' }]), true)
  assert.equal(becameCustomer(lead, { ...empty, customers: [{ subscription_start_date: '2026-05-01' }] }, []), true)
  assert.equal(becameCustomer(lead, { ...empty, orders: [{ id: 'o', status: 'pending', paid_at: null, created_at: '2026-05-01', course: true }] }, []), false)
})

test('chunk splits ids into batches that keep request URLs short', async () => {
  const { chunk } = await import('../src/lib/customerJourney.ts')
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]])
  assert.deepEqual(chunk([], 2), [])
  assert.equal(chunk(Array.from({ length: 450 }, (_, i) => i), 150).length, 3)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { personHats, personTimeline } from '../src/lib/personProfile.ts'

const empty = { leads: [], customers: [], students: [], assignments: [], meetings: [], enrollments: [], orders: [], trials: [] }
const now = new Date('2026-12-12T10:00:00Z').getTime()

test('hats come in any combination, with active and past roles marked', () => {
  const hats = personHats({
    ...empty,
    customers: [{ id: 'c', status: 'cancelled', subscription_start_date: '2025-01-01', subscription_end_date: '2025-06-01' }],
    students: [{ id: 's', status: 'active', created_at: '2026-01-01' }],
    enrollments: [{ id: 'e', joined_on: '2026-02-01', cohort: { id: 'k', course_type: 'swing', name: 'מחזור 3' } }],
    orders: [{ id: 'o', status: 'paid', course: true, product_name: 'קורס דיגיטלי', created_at: '2026-03-01', paid_at: '2026-03-01' },
             { id: 'p', status: 'pending', course: false, product_name: 'אינדיקטור', created_at: '2026-03-02', paid_at: null }],
  }, now)
  assert.deepEqual(hats, [
    { hat: 'indicator', active: false },
    { hat: 'digital_course', active: true },
    { hat: 'frontal_swing', active: true },
    { hat: 'student', active: true },
  ])
})

test('a lead in a trial that has not expired yet is an active trial, a plain irrelevant lead is a past lead', () => {
  assert.deepEqual(personHats({ ...empty, leads: [{ status: 'trial_week', trial_week_expiry: '2026-12-15' }] }, now), [{ hat: 'trial', active: true }])
  assert.deepEqual(personHats({ ...empty, leads: [{ status: 'not_relevant', trial_week_expiry: null }] }, now), [{ hat: 'lead', active: false }])
})

test('removing a coupon from trials hides its active badge but keeps redemption history', () => {
  const coupon = { redeemed_at: '2026-12-01', expires_at: '2026-12-31', archived_at: '2026-12-10' }
  const records = { ...empty, trials: [coupon] }
  assert.deepEqual(personHats(records, now), [])
  assert.equal(personTimeline(records)[0].title, 'מימש קופון ניסיון לאינדיקטור')
  assert.deepEqual(personHats({ ...empty, trials: [coupon, { ...coupon, archived_at: null }] }, now), [
    { hat: 'trial', active: true },
  ])
})

test('timeline merges every source newest first and links back to the original screens', () => {
  const t = personTimeline({
    ...empty,
    leads: [{ id: 'l', status: 'relevant', created_at: '2025-05-01T00:00:00Z', source: 'אינסטגרם' }],
    customers: [{ id: 'c', status: 'active', plan: 'pro', period: 'חודשי', subscription_start_date: '2025-07-01', subscription_end_date: '2026-07-01' }],
    meetings: [{ id: 'm', status: 'completed', starts_at: '2026-01-10T10:00:00Z', topic: 'ניהול סיכונים' }, { id: 'x', status: 'cancelled', starts_at: '2026-02-01T10:00:00Z' }],
    assignments: [{ mentor_user_id: 'u1', valid_from: '2025-12-01', valid_to: null }],
  }, () => 'אופק')
  assert.deepEqual(t.map(e => e.title), ['פגישת ליווי', 'שויך למנטור אופק', 'התחיל מנוי אינדיקטור', 'נכנס כליד'])
  assert.equal(t[0].path, '/mentoring/meetings/m/edit')
  assert.equal(t[3].detail, 'אינסטגרם')
})

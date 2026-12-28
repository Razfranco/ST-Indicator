import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatTrialExpiry } from '../src/lib/format.ts'
import { grantedTrialRows, websiteTrialNeedsAttention, websiteTrialPhase } from '../src/lib/websiteTrialRows.ts'

const order = { id: 'order-1', full_name: 'Test buyer', email: 'test@example.com', phone: '0500000000', status: 'paid' }
const trial = { id: 'trial-1', order_id: order.id, redeemed_at: '2026-11-04T11:32:08Z', expires_at: '2026-12-04T11:32:08Z', access_granted_at: '2026-11-04T12:00:00Z', access_removed_at: null, notified_at: '2026-11-04T11:32:09Z', tradingview_username: 'Trader' }
test('coupon results only appear once the actual trial has ended', () => {
  const end = Date.parse(trial.expires_at)
  assert.equal(websiteTrialPhase({ ...trial, redeemed_at: null }, 'purchased', end), null)
  assert.equal(websiteTrialPhase({ ...trial, expires_at: null }, undefined, end), null)
  assert.equal(websiteTrialPhase(trial, 'purchased', end - 1), 'active')
  assert.equal(websiteTrialPhase(trial, undefined, end), 'expired')
  assert.equal(websiteTrialPhase(trial, 'purchased', end), 'purchased')
  assert.equal(websiteTrialPhase(trial, 'not_purchased', end), 'not_purchased')
})
test('only granted redemptions join the shared rows and preserve canonical dates and source', () => {
  const rows = grantedTrialRows([order], [trial, { ...trial, id: 'pending', access_granted_at: null }, { ...trial, id: 'unused', redeemed_at: null }, { ...trial, id: 'unmatched', order_id: 'other' }])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].source, 'מימוש קופון קורס דיגיטלי')
  assert.equal(rows[0].trial_week_expiry, trial.expires_at)
  assert.equal(rows[0].created_at, trial.redeemed_at)
  assert.equal(rows[0].handled, false)
  assert.equal(rows[0].id, 'website-trial:trial-1')
  assert.match(rows[0].note, /Trader/)
})
test('removed access remains visible as history, with resolved attention', () => {
  const rows = grantedTrialRows([{ ...order, status: 'refunded' }], [{ ...trial, access_removed_at: '2026-12-04T12:00:00Z' }])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].handled, true)
  assert.match(rows[0].note, /גישה הוסרה/)
  assert.match(rows[0].note, /זוכתה/)
  assert.equal(trial.access_removed_at, null)
})

test('archived coupon trials stay out of the operational table', () => {
  const archived = { ...trial, archived_at: '2026-11-05T12:00:00Z' }
  const end = Date.parse(archived.expires_at)
  assert.equal(grantedTrialRows([order], [archived]).length, 0)
  assert.equal(websiteTrialPhase(archived, undefined, end - 1), 'archived')
  assert.equal(websiteTrialPhase(archived, 'purchased', end), 'purchased')
  assert.equal(websiteTrialNeedsAttention(archived, end - 1), false)
  assert.equal(websiteTrialNeedsAttention({ ...archived, notified_at: null }, end - 1), false)
  assert.equal(websiteTrialNeedsAttention(trial, end - 1), true)
  assert.equal(websiteTrialPhase({ ...trial, access_removed_at: '2026-11-05T12:00:00Z' }, undefined, end - 1), 'access_removed')
})

test('trial expiry uses a padded date without time for both date columns and timestamps', () => {
  assert.equal(formatTrialExpiry('2026-12-04'), '04.12.2026')
  assert.equal(formatTrialExpiry('2026-12-04T11:32:08Z'), '04.12.2026')
  assert.equal(formatTrialExpiry('2026-12-03T23:32:08Z'), '04.12.2026')
  assert.equal(formatTrialExpiry(null), '—')
  assert.equal(formatTrialExpiry('invalid'), '—')
})

test('saved outcomes attach to coupon rows by website trial id', () => {
  const rows = grantedTrialRows([order], [trial, { ...trial, id: 'trial-2' }], new Map([['trial-1', 'purchased']]))
  assert.deepEqual(rows.map(r => r.trial_outcome), ['purchased', null])
})

test('trial status separates active, expired awaiting update, and expired outcomes', async () => {
  const { trialPhase } = await import('../src/lib/trialPhase.ts')
  const day = 86400000
  const future = new Date(Date.now() + 3 * day).toISOString()
  const past = new Date(Date.now() - 3 * day).toISOString()
  const today = new Date().toISOString()
  assert.equal(trialPhase({ trial_week_expiry: future, trial_outcome: null }), 'active')
  assert.equal(trialPhase({ trial_week_expiry: today, trial_outcome: null }), 'active')
  assert.equal(trialPhase({ trial_week_expiry: past, trial_outcome: null }), 'expired')
  assert.equal(trialPhase({ trial_week_expiry: past, trial_outcome: 'purchased' }), 'purchased')
  assert.equal(trialPhase({ trial_week_expiry: past, trial_outcome: 'not_purchased' }), 'not_purchased')
})

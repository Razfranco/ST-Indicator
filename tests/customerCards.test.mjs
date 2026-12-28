import { test } from 'node:test'
import assert from 'node:assert/strict'
import { customerCards } from '../src/lib/customerCards.ts'

test('course orders stay separate per person even when the product names match', () => {
  const orders = ['paid', 'fulfilled', 'refunded', 'paid'].map((status, i) => ({
    id: String(i), course: true, status, product_name: 'ICT',
  }))
  const rows = customerCards({
    people: [{ id: 'a' }, { id: 'b' }],
    links: orders.map(o => ({
      source_type: 'website_order', source_id: o.id, person_id: o.id === '3' ? 'b' : 'a',
    })),
    orders, subscriptions: [], enrollments: [], cohorts: [], crmClients: [], tracks: [],
  })
  assert.deepEqual(rows[0].courseOrders, [orders[0], orders[1]])
  assert.deepEqual(rows[1].courseOrders, [orders[3]])
})

test('one customer card lists all verified products and only indicator has active or former status', () => {
  const rows = customerCards({
    people: [{ id: 'multi' }, { id: 'lead-only' }, { id: 'former' }],
    links: [
      { source_type: 'customer', source_id: 'old-sub', person_id: 'multi' },
      { source_type: 'customer', source_id: 'new-sub', person_id: 'multi' },
      { source_type: 'customer', source_id: 'cancelled-sub', person_id: 'former' },
      { source_type: 'crm_client', source_id: 'paid', person_id: 'multi' },
      { source_type: 'student', source_id: 'student', person_id: 'multi' },
      { source_type: 'lead', source_id: 'old-lead', person_id: 'lead-only' },
    ],
    subscriptions: [{ id: 'old-sub', active: false }, { id: 'new-sub', active: true }, { id: 'cancelled-sub', active: false }],
    enrollments: [{ student_id: 'student', cohort_id: 'cohort' }],
    cohorts: [{ id: 'cohort', course_type: 'swing' }],
    crmClients: [{ id: 'paid', purchased_products: ['סווינג פרונטלי', 'קורס דיגיטלי'] }],
    orders: [], tracks: [],
  })
  assert.deepEqual(rows.map(row => row.person.id), ['multi', 'former'])
  const [multi, former] = rows
  assert.deepEqual(multi.products[0], { label: 'אינדיקטור', indicatorStatus: 'active' })
  assert.deepEqual(new Set(multi.products.slice(1).map(p => p.label)), new Set(['קורס סווינג פרונטלי', 'קורס דיגיטלי', 'ליווי אישי']))
  assert.ok(multi.products.slice(1).every(p => p.indicatorStatus === undefined))
  assert.deepEqual(former.products, [{ label: 'אינדיקטור', indicatorStatus: 'former' }])
})

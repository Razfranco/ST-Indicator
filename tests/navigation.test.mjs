import test from 'node:test'
import assert from 'node:assert/strict'
import { workspaceNav, findNavItem, isNarrowRoute, homePathFor } from '../src/lib/navigation.ts'

const all = { business: true, mentor: true, admin: true, performance: true }
const mentorOnly = { business: false, mentor: true, admin: false, performance: false }

const paths = (groups) => groups.flatMap((g) => g.items.map((i) => i.to))

test('mentor without business access sees only home and academy', () => {
  const groups = workspaceNav(mentorOnly)
  assert.deepEqual(groups.map((g) => g.id), ['home', 'academy'])
  assert.ok(!paths(groups).some((p) => p.startsWith('/business')))
  assert.ok(!paths(groups).includes('/mentoring/assignments'))
  assert.ok(!paths(groups).includes('/mentoring/ai-settings'))
})

test('admin with all access gets business groups and admin-only academy items', () => {
  const groups = workspaceNav(all)
  assert.deepEqual(groups.map((g) => g.id), ['home', 'customers', 'finance', 'academy'])
  assert.ok(paths(groups).includes('/mentoring/assignments'))
  assert.ok(paths(groups).includes('/business/people'))
})

test('business user without mentor access has no academy group', () => {
  const groups = workspaceNav({ business: true, mentor: false, admin: false, performance: false })
  assert.ok(!groups.some((g) => g.id === 'academy'))
})

test('findNavItem matches the longest prefix', () => {
  const groups = workspaceNav(all)
  assert.equal(findNavItem(groups, '/business/people/abc')?.item.label, 'אנשים')
  assert.equal(findNavItem(groups, '/business/people/review')?.item.to, '/business/people/review')
  assert.equal(findNavItem(groups, '/mentoring/meetings/x/edit')?.group.label, 'אקדמיה')
  assert.equal(findNavItem(groups, '/nowhere'), null)
})

test('form routes are narrow', () => {
  assert.equal(isNarrowRoute('/mentoring/meetings/new'), true)
  assert.equal(isNarrowRoute('/business/customers/1/edit'), true)
  assert.equal(isNarrowRoute('/business/people'), false)
})

test('home path depends on access', () => {
  assert.equal(homePathFor(all), '/home')
  assert.equal(homePathFor(mentorOnly), '/home')
  assert.equal(homePathFor({ business: false, mentor: false, admin: false, performance: true }), '/performance')
  assert.equal(homePathFor({ business: false, mentor: false, admin: false, performance: false }), null)
})

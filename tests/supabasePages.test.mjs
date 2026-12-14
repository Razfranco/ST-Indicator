import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readAllPages } from '../src/lib/supabasePages.ts'

test('loads people beyond the API row limit and retains the final card', async () => {
  const rows = Array.from({ length: 1420 }, (_, i) => ({ id: String(i) }))
  const requests = []
  const result = await readAllPages(async (from, to) => {
    requests.push([from, to])
    return { data: rows.slice(from, to + 1), error: null }
  })
  assert.deepEqual(requests, [[0, 499], [500, 999], [1000, 1499]])
  assert.equal(result.length, 1420)
  assert.equal(result.at(-1).id, '1419')
})

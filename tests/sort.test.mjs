import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blankToUndefined, compareValues } from '../src/lib/sort.ts'

test('blankToUndefined: ריקים הופכים ל-undefined, אפס נשמר', () => {
  assert.equal(blankToUndefined(null), undefined)
  assert.equal(blankToUndefined(''), undefined)
  assert.equal(blankToUndefined(undefined), undefined)
  assert.equal(blankToUndefined(0), 0)
  assert.equal(blankToUndefined('א'), 'א')
})

test('compareValues: מספרים, עברית וסדר טבעי', () => {
  assert.deepEqual([10, -2, 3].sort(compareValues), [-2, 3, 10])
  assert.deepEqual(['בני', 'אבי', 'גיל'].sort(compareValues), ['אבי', 'בני', 'גיל'])
  assert.deepEqual(['מחזור 10', 'מחזור 2'].sort(compareValues), ['מחזור 2', 'מחזור 10'])
  assert.equal(compareValues('abc', 'ABC'), 0)
})

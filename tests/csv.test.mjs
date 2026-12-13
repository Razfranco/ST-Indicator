import test from 'node:test'
import assert from 'node:assert/strict'
import { toCsv } from '../src/lib/csv.ts'

test('toCsv adds BOM for Excel Hebrew and escapes commas, quotes, newlines', () => {
  const csv = toCsv(['שם', 'הערה', 'סכום'], [['דנה', 'אמרה "היי", ואז\nהלכה', 1200], ['יוסי', null, -5]])
  assert.ok(csv.startsWith('﻿'))
  assert.equal(csv.slice(1), 'שם,הערה,סכום\r\nדנה,"אמרה ""היי"", ואז\nהלכה",1200\r\nיוסי,,-5')
})

test('toCsv neutralises spreadsheet formulas', () => {
  const csv = toCsv(['a'], [['=SUM(A1)'], ['+972'], ['-5']])
  assert.equal(csv.slice(1), "a\r\n'=SUM(A1)\r\n'+972\r\n-5")
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freshDb, migrationFiles } from './harness.mjs'

test('all migrations apply in order on a fresh database', async () => {
  const db = await freshDb()
  const { rows } = await db.query(`select count(*)::int n from pg_tables where schemaname='public'`)
  assert(rows[0].n > 10)
  assert((await migrationFiles()).length >= 29)
})

test('new migrations can be run a second time without errors', async () => {
  const { readFile } = await import('node:fs/promises')
  const db = await freshDb()
  for (const f of (await migrationFiles()).filter(f => f >= '0030')) {
    await db.exec(await readFile(new URL('../../supabase/migrations/' + f, import.meta.url), 'utf8'))
  }
})

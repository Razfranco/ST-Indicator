import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const root = new URL('../../', import.meta.url).pathname
const migrationsDir = join(root, 'supabase/migrations')

export async function migrationFiles() {
  return (await readdir(migrationsDir)).filter(f => /^\d{4}_.*\.sql$/.test(f)).sort()
}

/** Fresh in-process Postgres with Supabase stubs and every migration applied in order. */
export async function freshDb({ upTo } = {}) {
  const db = new PGlite({ extensions: { pgcrypto } })
  await db.exec(await readFile(join(root, 'tests/db/supabaseStubs.sql'), 'utf8'))
  for (const file of await migrationFiles()) {
    if (upTo && file > upTo) break
    try { await db.exec(await readFile(join(migrationsDir, file), 'utf8')) }
    catch (e) { throw new Error(`${file}: ${e.message}`) }
  }
  return db
}

/** Creates an auth user + profile. Flags default to a plain approved user. */
export async function makeUser(db, { email = crypto.randomUUID() + '@test.local', role = 'member', approved = true, business = false, mentor = false } = {}) {
  const { rows: [u] } = await db.query('insert into auth.users(email) values($1) returning id', [email])
  await db.query(
    `insert into public.profiles(id,email,role,approved,business_access,mentor_access) values($1,$2,$3,$4,$5,$6)
     on conflict (id) do update set role=excluded.role,approved=excluded.approved,business_access=excluded.business_access,mentor_access=excluded.mentor_access`,
    [u.id, email, role, approved, business, mentor])
  return u.id
}

/** Runs fn as an authenticated user inside a transaction that is always rolled back. Errors propagate. */
export async function asUser(db, userId, fn) {
  let result
  await db.transaction(async tx => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId])
    await tx.exec('set local role authenticated')
    result = await fn(tx)
    await tx.rollback()
  })
  return result
}

/** Makes later superuser calls act as this user for auth.uid() checks (RLS still bypassed). */
export async function actAs(db, userId) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId])
}

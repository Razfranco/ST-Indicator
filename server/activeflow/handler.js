import { timingSafeEqual } from 'node:crypto'
import { waitUntil } from '@vercel/functions'
import { serverEnv } from '../mentoring-ai/env.js'
import { jsonError } from '../mentoring-ai/http.js'
import { fetchActiveflowPage, mapActiveflowPage } from './client.js'

const fields = ['added', 'updated', 'clients_linked', 'clients_unmatched', 'error_count']
const WRITE_BATCH_SIZE = 25
const resumableErrors = new Set(['time_budget', 'crm_unavailable', 'crm_rate_limit', 'database_timeout', 'database_unavailable'])
const crmErrors = new Set(['crm_auth', 'crm_unavailable', 'crm_rate_limit', 'crm_response_invalid'])

export function activeflowEnv() {
  const shared = serverEnv()
  return {
    url: shared.BUSINESS_SUPABASE_URL,
    publicKey: shared.BUSINESS_SUPABASE_ANON_KEY,
    cron: shared.CRON_SECRET,
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY,
    crmKey: process.env.ACTIVEFLOW_API_KEY,
  }
}

function cronAuthorized(header, secret) {
  if (!secret || !header || header.length > 8000) return false
  const supplied = Buffer.from(header)
  const expected = Buffer.from('Bearer ' + secret)
  return supplied.length === expected.length && timingSafeEqual(supplied, expected)
}

async function businessAuthorized(env, authorization, fetcher) {
  const response = await fetcher(env.url + '/rest/v1/rpc/is_business_admin', {
    method: 'POST', headers: { apikey: env.publicKey, Authorization: authorization, 'Content-Type': 'application/json' },
    body: '{}', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000),
  })
  if (response.status === 401 || response.status === 403) return false
  if (!response.ok) throw Error('authorization_unavailable')
  return await response.json() === true
}

function database(env, fetcher) {
  const auth = env.serviceKey.startsWith('sb_secret_') ? {} : { Authorization: 'Bearer ' + env.serviceKey }
  return async (path, method = 'GET', data) => {
    const response = await fetcher(env.url + '/rest/v1/' + path, {
      method, headers: { apikey: env.serviceKey, ...auth, 'Content-Type': 'application/json' },
      body: data === undefined ? undefined : JSON.stringify(data),
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(20000),
    })
    if (!response.ok) {
      const error = await response.json().catch(() => null)
      if (error?.code === '57014' || response.status === 504) throw Error('database_timeout')
      throw Error('database_unavailable')
    }
    return response.status === 204 ? null : response.json()
  }
}

export async function runActiveflowSync(runId, db, key, fetcher = fetch, budgetMs = 185000) {
  const start = Date.now()
  const totals = Object.fromEntries(fields.map(field => [field, 0]))
  let kind = 'leads'
  let page = 1
  let errorCode = null
  let complete = false
  const save = (details) => db('crm_sync_runs?id=eq.' + encodeURIComponent(runId), 'PATCH', { ...totals, ...details })
  try {
    const previous = (await db('crm_sync_runs?select=next_kind,next_page,error_code&finished_at=not.is.null&order=finished_at.desc&limit=1'))?.[0]
    if (resumableErrors.has(previous?.error_code) && ['leads', 'clients'].includes(previous?.next_kind) &&
      Number.isSafeInteger(previous?.next_page) && previous.next_page > 0) {
      kind = previous.next_kind
      page = previous.next_page
    }
    pages: while (Date.now() - start < budgetMs) {
      const response = await fetchActiveflowPage(kind, page, key, fetcher)
      const { mapped, errors } = mapActiveflowPage(kind, response.items)
      totals.error_count += errors
      for (let offset = 0; offset < mapped.length; offset += WRITE_BATCH_SIZE) {
        if (Date.now() - start >= budgetMs) break pages
        const counts = await db('rpc/apply_activeflow_page', 'POST', {
          p_kind: kind, p_items: mapped.slice(offset, offset + WRITE_BATCH_SIZE),
        })
        for (const field of fields) totals[field] += counts[field]
      }
      if (response.more) page++
      else if (kind === 'leads') { kind = 'clients'; page = 1 }
      else { complete = true; break }
      await save({ next_kind: kind, next_page: page })
    }
    if (!complete) errorCode = 'time_budget'
    else if (totals.error_count) errorCode = 'items_failed'
  } catch (error) {
    errorCode = crmErrors.has(error.message) ? error.message :
      error.message === 'database_timeout' || error.name === 'TimeoutError' ? 'database_timeout' : 'database_unavailable'
    totals.error_count++
  }
  const resumable = resumableErrors.has(errorCode)
  const status = !errorCode ? 'success' : complete || errorCode === 'time_budget' ? 'partial' : 'failed'
  await save({
    status, error_code: errorCode, finished_at: new Date().toISOString(),
    next_kind: resumable ? kind : null, next_page: resumable ? page : null,
  })
}

export async function handleActiveflowSync(req, env = activeflowEnv(), fetcher = fetch) {
  const authorization = req.headers.get('authorization')
  if (req.method === 'GET') {
    if (!cronAuthorized(authorization, env.cron)) return jsonError(401, 'unauthorized')
  } else if (req.method === 'POST') {
    if (!authorization?.startsWith('Bearer ') || authorization.length > 8000) return jsonError(401, 'unauthorized')
    const origin = req.headers.get('origin')
    if (origin && origin !== new URL(req.url).origin) return jsonError(403, 'forbidden')
  } else return jsonError(405, 'invalid_method')

  try {
    if (!env.url || !env.publicKey) return jsonError(503, 'not_configured')
    if (req.method === 'POST' && !(await businessAuthorized(env, authorization, fetcher)))
      return jsonError(403, 'forbidden')
    if (!env.serviceKey || !env.crmKey) return jsonError(503, 'not_configured')
    const db = database(env, fetcher)
    const id = await db('rpc/start_activeflow_sync', 'POST', {})
    if (!id) return jsonError(409, 'already_running')
    const task = runActiveflowSync(id, db, env.crmKey, fetcher).catch(() => {
      // The next run marks interrupted attempts as failed. Keep secrets and payloads out of logs.
    })
    try { waitUntil(task) } catch { /* The local runtime does not have Vercel's request context. */ }
    return Response.json({ id }, { status: 202, headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return jsonError(503, 'unavailable')
  }
}

import { timingSafeEqual } from 'node:crypto'
import { waitUntil } from '@vercel/functions'
import { serverEnv } from '../mentoring-ai/env.js'
import { jsonError } from '../mentoring-ai/http.js'
import {
  approvedLeadStatuses, enrichClosedActiveflowLead, fetchActiveflowClients, fetchClosedActiveflowLeads,
  fetchWonLabels, mapClosedActiveflowLead, readPaidActiveflowClient,
} from './client.js'

const fields = ['added', 'updated', 'clients_linked', 'clients_unmatched', 'error_count']
const CRM_BATCH_SIZE = 4
const CLOSED_BATCH_SIZE = 25
const syncPhases = [
  { kind: 'closed_won', status: approvedLeadStatuses.closed_won },
  { kind: 'closed_deal', status: approvedLeadStatuses.closed_deal },
  { kind: 'won_products', status: approvedLeadStatuses.closed_won, details: true },
  { kind: 'deal_products', status: approvedLeadStatuses.closed_deal, details: true },
  { kind: 'clients' },
]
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
  const deadline = Date.now() + budgetMs
  const totals = Object.fromEntries(fields.map(field => [field, 0]))
  let phaseIndex = 0
  let page = 1
  let offset = 0
  let errorCode = null
  let complete = false
  const save = details => db('crm_sync_runs?id=eq.' + encodeURIComponent(runId), 'PATCH', { ...totals, ...details })
  const ensureTime = () => {
    if (Date.now() >= deadline) throw Error('time_budget')
  }

  let wonLabels
  const loadWonLabels = () => wonLabels ??= fetchWonLabels(key, fetcher)
  let clientRecords
  async function loadClientRecords() {
    if (clientRecords) return clientRecords
    const all = []
    for (let clientPage = 1, more = true; more; clientPage++) {
      ensureTime()
      const result = await fetchActiveflowClients(clientPage, key, fetcher)
      all.push(...result.items)
      more = result.more
    }
    clientRecords = all
    return all
  }

  try {
    const previous = (await db('crm_sync_runs?select=next_kind,next_page,next_offset,error_code&scope=eq.verified_customers&finished_at=not.is.null&order=finished_at.desc&limit=1'))?.[0]
    const resumePhase = syncPhases.findIndex(phase => phase.kind === previous?.next_kind)
    if (resumePhase >= 0 && resumableErrors.has(previous?.error_code) && Number.isSafeInteger(previous.next_page) &&
      previous.next_page > 0 && Number.isSafeInteger(previous.next_offset) && previous.next_offset >= 0) {
      phaseIndex = resumePhase
      page = previous.next_page
      offset = previous.next_offset
    }
    while (phaseIndex < syncPhases.length) {
      const phase = syncPhases[phaseIndex]
      ensureTime()
      const response = phase.status
        ? await fetchClosedActiveflowLeads(phase.status, page, key, fetcher)
        : await fetchActiveflowClients(page, key, fetcher)
      const peers = phase.status && offset < response.items.length ? await loadClientRecords() : []
      const batchSize = phase.status && !phase.details ? CLOSED_BATCH_SIZE : CRM_BATCH_SIZE
      while (offset < response.items.length) {
        ensureTime()
        const records = response.items.slice(offset, offset + batchSize)
        const results = await Promise.allSettled(records.map(async record => {
          if (!phase.status) return readPaidActiveflowClient(record, key, fetcher, ensureTime)
          if (!phase.details) return mapClosedActiveflowLead(record, phase.status, peers)
          return enrichClosedActiveflowLead(record, phase.status, peers, key, fetcher, ensureTime, loadWonLabels)
        }))
        const error = results.find(result => result.status === 'rejected' && result.reason.message !== 'invalid_record')
        if (error) throw error.reason
        const clients = results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : [])
        if (clients.length) {
          const counts = await db('rpc/apply_activeflow_customer_dates', 'POST', { p_clients: clients })
          for (const field of fields) totals[field] += counts[field]
        }
        totals.error_count += results.filter(result => result.status === 'rejected').length
        offset += records.length
        await save({ next_kind: phase.kind, next_page: page, next_offset: offset })
      }
      if (response.more) page++
      else { phaseIndex++; page = 1 }
      offset = 0
    }
    complete = true
    if (totals.error_count) errorCode = 'items_failed'
  } catch (error) {
    errorCode = crmErrors.has(error.message) || error.message === 'time_budget' ? error.message :
      error.message === 'database_timeout' || error.name === 'TimeoutError' ? 'database_timeout' : 'database_unavailable'
    if (errorCode !== 'time_budget') totals.error_count++
  }
  const resumable = resumableErrors.has(errorCode)
  const status = !errorCode ? 'success' : complete || errorCode === 'time_budget' ? 'partial' : 'failed'
  await save({
    status, error_code: errorCode, finished_at: new Date().toISOString(),
    next_kind: resumable ? syncPhases[phaseIndex].kind : null, next_page: resumable ? page : null, next_offset: resumable ? offset : null,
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
    const id = await db('rpc/start_activeflow_verified_customer_sync', 'POST', {})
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

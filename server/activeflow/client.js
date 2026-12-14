const API_ROOT = 'https://app.activeflow-crm.com/api/public/api/'
const PAGE_SIZE = 200

const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) || null : null

function mapContact(record) {
  const crm_id = text(record?.id, 200)
  if (!crm_id) throw Error('invalid_record')
  return {
    crm_id,
    phone: text(record.phone, 100),
    email: text(record.email, 320),
    source: text(record.source, 200),
    crm_status: text(record.status, 200),
  }
}

export function mapActiveflowLead(record) {
  const contact = mapContact(record)
  const full_name = text(record.name, 200)
  if (!full_name) throw Error('invalid_record')
  return { ...contact, full_name }
}

export function mapActiveflowPage(kind, items) {
  const mapped = []
  let errors = 0
  for (const item of items) {
    try { mapped.push(kind === 'leads' ? mapActiveflowLead(item) : mapContact(item)) }
    catch { errors++ }
  }
  return { mapped, errors }
}

export async function fetchActiveflowPage(kind, page, key, fetcher = fetch) {
  if ((kind !== 'leads' && kind !== 'clients') || !Number.isSafeInteger(page) || page < 1)
    throw Error('invalid_page')
  const url = new URL(kind, API_ROOT)
  url.search = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) }).toString()
  let response
  try {
    response = await fetcher(url, {
      method: 'GET', headers: { 'X-API-Key': key, Accept: 'application/json' },
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(18000),
    })
  } catch {
    throw Error('crm_unavailable')
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    if (response.status === 401 || response.status === 403) throw Error('crm_auth')
    if (response.status === 429) throw Error('crm_rate_limit')
    throw Error('crm_unavailable')
  }
  const data = (await response.json().catch(() => null))?.data
  if (!Array.isArray(data?.items) || data.items.length > PAGE_SIZE || data.page !== page ||
    !Number.isSafeInteger(data.pageSize) || data.pageSize < 1 || data.pageSize > PAGE_SIZE ||
    !Number.isSafeInteger(data.total) || data.total < 0)
    throw Error('crm_response_invalid')
  const more = data.page * data.pageSize < data.total
  if (more && !data.items.length) throw Error('crm_response_invalid')
  return { items: data.items, more }
}

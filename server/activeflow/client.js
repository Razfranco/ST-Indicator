const API_ROOT = 'https://app.activeflow-crm.com/api/public/api/'
const PAGE_SIZE = 100

export const approvedLeadStatuses = {
  closed_won: 'closed_won',
  closed_deal: 'נסגרה עסקה (אך לא פעיל כרגע)',
}

const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) || null : null

async function readActiveflow(path, params, key, fetcher) {
  const url = new URL(path, API_ROOT)
  url.search = new URLSearchParams(params).toString()
  let response
  try {
    response = await fetcher(url, {
      method: 'GET', headers: { 'X-API-Key': key, Accept: 'application/json' },
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(9000),
    })
  } catch {
    throw Error('crm_unavailable')
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    if (response.status === 401 || response.status === 403) throw Error('crm_auth')
    if (response.status === 404) throw Error('crm_not_found')
    if (response.status === 429) throw Error('crm_rate_limit')
    throw Error('crm_unavailable')
  }
  const data = (await response.json().catch(() => null))?.data
  if (!data || typeof data !== 'object') throw Error('crm_response_invalid')
  return data
}

async function readPage(path, page, params, key, fetcher) {
  const data = await readActiveflow(path, { ...params, page: String(page), pageSize: String(PAGE_SIZE) }, key, fetcher)
  if (!Array.isArray(data.items) || data.page !== page ||
    !Number.isSafeInteger(data.pageSize) || data.pageSize < 1 || data.pageSize > PAGE_SIZE ||
    data.items.length > data.pageSize || !Number.isSafeInteger(data.total) || data.total < 0)
    throw Error('crm_response_invalid')
  const more = data.page * data.pageSize < data.total
  if (more && !data.items.length) throw Error('crm_response_invalid')
  return { items: data.items, more }
}

export function fetchActiveflowClients(page, key, fetcher = fetch) {
  return readPage('clients', page, { sortBy: 'createdDate', sortDirection: 'asc' }, key, fetcher)
}

export function fetchClosedActiveflowLeads(status, page, key, fetcher = fetch) {
  if (!Object.values(approvedLeadStatuses).includes(status)) throw Error('invalid_record')
  return readPage('leads', page, { status, sortBy: 'createdDate', sortDirection: 'asc' }, key, fetcher)
}

const businessDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' })

function crmDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:$|T)/u.test(value)) return null
  const day = value.slice(0, 10)
  const calendarDate = new Date(day + 'T00:00:00Z')
  if (!Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== day) return null
  if (value === day) return day
  if (!/(?:Z|[+-]\d{2}:\d{2})$/u.test(value)) return null
  const timestamp = new Date(value)
  if (!Number.isFinite(timestamp.getTime())) return null
  return businessDay.format(timestamp)
}

const dateEvidence = (crm_joined_on, crm_joined_on_source) =>
  crm_joined_on ? { crm_joined_on, crm_joined_on_source } : {}

const acquisitionDate = record => crmDate(record?.acquisitionDate)

const statusKey = value => typeof value === 'string'
  ? value.trim().toLowerCase().replace(/[_-]+/gu, ' ').replace(/\s+/gu, ' ')
  : ''

const defaultWonLabels = ['won', 'closed won', 'נסגרה עסקה', 'עסקה נסגרה']

export async function fetchWonLabels(key, fetcher) {
  const statuses = await readActiveflow('lookup/statuses', { entityType: 'lead' }, key, fetcher)
  if (!Array.isArray(statuses)) throw Error('crm_response_invalid')
  return [...defaultWonLabels, ...statuses
    .filter(status => ['won', 'closed won'].includes(statusKey(status?.value)))
    .map(status => statusKey(status?.label)).filter(Boolean)]
}

function transitionDate(activity, wonLabels) {
  if (activity?.actionType !== 'status_update' || typeof activity.description !== 'string') return null
  const change = activity.description.match(/^status changed from (.+?) to (.+)$/iu)
    ?? activity.description.match(/^(?:הסטטוס|סטטוס) (?:השתנה|שונה) מ[-־ ]?(.+?) ל[-־ ]?(.+)$/u)
  if (!change || wonLabels.includes(statusKey(change[1])) || !wonLabels.includes(statusKey(change[2]))) return null
  return crmDate(activity.createdDate)
}

async function findWonDate(path, key, fetcher, checkBudget, wonLabels) {
  let earliest = null
  for (let page = 1, more = true; more; page++) {
    checkBudget()
    let activity
    try { activity = await readPage(path + '/activity', page, {}, key, fetcher) }
    catch (error) {
      if (error.message === 'crm_not_found') return earliest
      throw error
    }
    for (const item of activity.items) {
      const date = transitionDate(item, wonLabels)
      if (date && (!earliest || date < earliest)) earliest = date
    }
    more = activity.more
  }
  return earliest
}

const knownProductTags = [
  [/^(?:מנוי |לקוח )?אינדיקטור$/u, 'אינדיקטור'],
  [/^(?:קורס )?(?:פרונטלי סווינג|סווינג פרונטלי)$/u, 'קורס סווינג פרונטלי'],
  [/^(?:קורס )?(?:פרונטלי מסחר יומי|מסחר יומי פרונטלי)$/u, 'קורס מסחר יומי פרונטלי'],
  [/^קורס דיגיטלי$/u, 'קורס דיגיטלי'],
  [/^(?:מסלול )?ליווי אישי$/u, 'ליווי אישי'],
]
const purchasedFields = /^(?:purchased_?products?|ProductsPurchased|course_?name|product_?name|מוצרים? שנרכש(?:ו)?|מסלולים? שנרכש(?:ו)?|קורסים? שנרכש(?:ו)?|שם (?:הקורס|המוצר|המסלול))$/iu

function productNames(value) {
  return (Array.isArray(value) ? value : [value]).flatMap(raw =>
    typeof raw === 'string' ? raw.split(/[,;\n]/u).map(name => text(name, 200)).filter(Boolean) : [])
}

function tagsAsProducts(value) {
  return productNames(value).flatMap(label => {
    const cleaned = label.replace(/^(?:רכש(?:ה)?|לקוח(?:ה)?(?: של)?|מוצר שנרכש)\s*[:–-]?\s+/u, '')
    return knownProductTags.filter(([pattern]) => pattern.test(cleaned)).map(([, name]) => name)
  })
}

function cleanProducts(paidItems, record) {
  const products = paidItems.map(item => text(item?.productName, 200)).filter(Boolean)
  products.push(...tagsAsProducts(record.tags), ...tagsAsProducts(record.serviceType), ...tagsAsProducts(record.subStatus))
  for (const value of [record.serviceType, record.businessCategory]) {
    products.push(...productNames(value).filter(name => /^(?:קורס|ליווי|מנטורינג)\s+(?!ללא|לא\s|ניסיון|התעניינות)/u.test(name)))
  }
  for (const [field, value] of Object.entries(record.customFields ?? {})) {
    if (purchasedFields.test(field.trim())) products.push(...productNames(value))
  }
  for (const line of typeof record.notes === 'string' ? record.notes.split('\n') : []) {
    const field = line.match(/^\s*(?:קורס|מוצר|מסלול) שנרכש\s*[:–-]\s*(.+)$/u)
    if (field) products.push(...productNames(field[1]))
    const enrolled = line.match(/^\s*(?:רכש(?:ה)?|סגר(?:ה)?|נרש(?:ם|מה))\s*[:–-]?\s+(.+)$/u)
    if (enrolled) products.push(...tagsAsProducts(enrolled[1].replace(/^ל(?:קורס|ליווי)\s/u, match => match.slice(1))))
  }
  return [...new Set(products.map(name => tagsAsProducts(name)[0] ?? name))].sort((a, b) => a.localeCompare(b, 'he'))
}

export async function readPaidActiveflowClient(record, key, fetcher, checkBudget) {
  const id = text(record?.id, 200)
  if (!id) throw Error('invalid_record')
  const path = 'clients/' + encodeURIComponent(id)
  const paidItems = []
  let paid = false
  let firstPaidSale = null
  for (let page = 1, more = true; more; page++) {
    checkBudget()
    const sales = await readPage(path + '/sales', page, { status: 'paid' }, key, fetcher)
    more = sales.more
    for (const sale of sales.items) {
      if (text(sale?.status, 50)?.toLowerCase() !== 'paid') continue
      const saleId = text(sale.id, 200)
      if (!saleId) throw Error('invalid_record')
      checkBudget()
      const details = Array.isArray(sale.items) ? sale :
        await readActiveflow('sales/' + encodeURIComponent(saleId), {}, key, fetcher)
      if (text(details.status, 50)?.toLowerCase() !== 'paid') continue
      if (!Array.isArray(details.items)) throw Error('crm_response_invalid')
      paid = true
      const saleDate = crmDate(details.saleDate) ?? crmDate(sale.saleDate)
      if (saleDate && (!firstPaidSale || saleDate < firstPaidSale)) firstPaidSale = saleDate
      paidItems.push(...details.items)
    }
  }
  if (!paid) return null
  checkBudget()
  const profile = { ...record, ...await readActiveflow(path, {}, key, fetcher) }
  return {
    ...mapCustomer(profile, id, paidItems, 'paid_sale'),
    ...dateEvidence(firstPaidSale, 'paid_sale_date'),
    ...dateEvidence(acquisitionDate(profile), 'acquisition_date'),
  }
}

function mapCustomer(profile, id, paidItems, evidence) {
  const fullName = text(profile.name, 200)
  if (!fullName) throw Error('invalid_record')
  return {
    crm_id: id, full_name: fullName, phone: text(profile.phone, 100), email: text(profile.email, 320),
    source: text(profile.source, 200), crm_status: text(profile.status, 200),
    purchased_products: cleanProducts(paidItems, profile), evidence,
  }
}

export function mapClosedActiveflowLead(record, status, peerClients = []) {
  if (text(record?.status, 200) !== status || !Object.values(approvedLeadStatuses).includes(status)) return null
  const id = text(record.id, 200)
  if (!id) throw Error('invalid_record')
  const customer = mapCustomer(record, 'lead:' + id, [], 'closed_deal')
  const joinedOn = acquisitionDate(record) ?? acquisitionDate(matchingClient(customer, peerClients))
  return { ...customer, ...dateEvidence(joinedOn, 'acquisition_date') }
}

function phoneKey(value) {
  return (value ?? '').replace(/\D/g, '').replace(/^972/, '0')
}

function matchingClient(lead, clients) {
  const phone = phoneKey(lead.phone)
  const email = lead.email?.toLowerCase()
  const firstName = lead.full_name.split(/\s+/u)[0]?.toLowerCase()
  const matches = clients.filter(client =>
    (email && text(client.email, 320)?.toLowerCase() === email) ||
    (phone.length >= 9 && phoneKey(text(client.phone, 100)) === phone &&
      text(client.name, 200)?.split(/\s+/u)[0]?.toLowerCase() === firstName))
  return matches.length === 1 ? matches[0] : null
}

async function readExistingProfile(path, key, fetcher) {
  try { return await readActiveflow(path, {}, key, fetcher) }
  catch (error) {
    if (error.message === 'crm_not_found') return null
    throw error
  }
}

export async function enrichClosedActiveflowLead(
  record, status, peerClients, key, fetcher, checkBudget, loadWonLabels = async () => defaultWonLabels,
) {
  const mapped = mapClosedActiveflowLead(record, status, peerClients)
  if (!mapped || (mapped.purchased_products.length && mapped.crm_joined_on)) return mapped
  const peer = matchingClient(mapped, peerClients)
  const peerPath = peer?.id ? 'clients/' + encodeURIComponent(peer.id) : null
  const leadPath = 'leads/' + encodeURIComponent(record.id)
  let products = mapped.purchased_products.length ? mapped.purchased_products : cleanProducts([], peer ?? {})
  let joinedOn = mapped.crm_joined_on ?? acquisitionDate(peer)
  if (products.length && joinedOn) return { ...mapped, purchased_products: products, ...dateEvidence(joinedOn, 'acquisition_date') }

  checkBudget()
  const profile = await readExistingProfile(leadPath, key, fetcher)
  if (profile?.status && profile.status !== status) return null
  const enriched = mapClosedActiveflowLead({ ...record, ...profile, status }, status)
  if (enriched.purchased_products.length) products = enriched.purchased_products
  joinedOn ??= enriched.crm_joined_on
  if (peerPath && (!products.length || !joinedOn)) {
    checkBudget()
    const client = await readExistingProfile(peerPath, key, fetcher)
    if (!products.length && client) products = cleanProducts([], client)
    joinedOn ??= acquisitionDate(client)
  }

  if (joinedOn) return { ...enriched, purchased_products: products, ...dateEvidence(joinedOn, 'acquisition_date') }
  checkBudget()
  const wonLabels = await loadWonLabels()
  const changedOn = await findWonDate(leadPath, key, fetcher, checkBudget, wonLabels)
    ?? (peerPath ? await findWonDate(peerPath, key, fetcher, checkBudget, wonLabels) : null)
  return { ...enriched, purchased_products: products, ...dateEvidence(changedOn, 'status_change') }
}

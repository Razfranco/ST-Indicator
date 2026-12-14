import { expect, test, vi } from 'vitest'
import { handleActiveflowSync, runActiveflowSync } from '../../server/activeflow/handler.js'

const page = (items: unknown[], n = 1, total = items.length) => Response.json({
  data: { items, page: n, pageSize: 100, total },
})

test('anonymous and mentoring-only users cannot run the synchronization', async () => {
  const url = 'https://platform.test/api/activeflow-sync'
  const env = { url: 'https://project.supabase.co', publicKey: 'public-fixture', crmKey: 'fixture', serviceKey: 'fixture' }
  const fetcher = vi.fn(async () => Response.json(false))
  expect((await handleActiveflowSync(new Request(url), env, fetcher)).status).toBe(401)
  expect(fetcher).not.toHaveBeenCalled()
  const request = new Request(url, { method: 'POST', headers: { Authorization: 'Bearer fixture-user' } })
  expect((await handleActiveflowSync(request, env, fetcher)).status).toBe(403)
  expect(fetcher).toHaveBeenCalledTimes(1)
})

test('imports only paid customers and reads products from sale items and verified customer fields', async () => {
  const db = vi.fn(async (path: string, _method?: string, data?: unknown) => {
    if (path.startsWith('crm_sync_runs?select=')) return []
    if (path === 'rpc/apply_activeflow_paid_clients') {
      expect(data).toEqual({ p_clients: [{
        crm_id: 'paid', full_name: 'לקוח בדיקה', phone: null, email: 'synthetic@example.test',
        source: null, crm_status: 'active', purchased_products: expect.arrayContaining(['קורס סווינג פרונטלי', 'ליווי אישי', 'מוצר דוגמה']),
      }] })
      return { added: 1, updated: 0, clients_linked: 1, clients_unmatched: 0, error_count: 0 }
    }
    return null
  })
  const fetcher = vi.fn(async (url: URL, init: RequestInit) => {
    expect(url.origin).toBe('https://app.activeflow-crm.com')
    expect(init.method).toBe('GET')
    expect(new Headers(init.headers).get('X-API-Key')).toBe('fixture')
    switch (url.pathname.replace('/api/public/api/', '')) {
      case 'clients': return page([{ id: 'paid' }, { id: 'unpaid' }])
      case 'clients/unpaid/sales': return page([{ id: 'draft-sale', status: 'draft' }])
      case 'clients/paid/sales':
        expect(url.searchParams.get('status')).toBe('paid')
        return page([{ id: 'sale', status: 'paid' }])
      case 'sales/sale': return Response.json({ data: { status: 'paid', items: [{ productName: 'קורס סווינג פרונטלי' }] } })
      case 'clients/paid': return Response.json({ data: {
        name: 'לקוח בדיקה', email: 'synthetic@example.test', status: 'active', tags: ['רכש ליווי אישי', 'מתעניין באינדיקטור'],
        customFields: { purchasedProduct: 'מוצר דוגמה' },
      } })
      default: throw Error('Unexpected CRM request')
    }
  })
  await runActiveflowSync('run-fixture', db, 'fixture', fetcher)
  expect(db.mock.calls.at(-1)?.[2]).toMatchObject({ status: 'success', added: 1, clients_linked: 1, error_count: 0 })
  expect(fetcher.mock.calls.some(([url]) => url.pathname.includes('/leads'))).toBe(false)
})

test('resumes after an already committed group when the following CRM request is rate limited', async () => {
  const db = vi.fn(async (path: string, _method?: string, _data?: unknown) => {
    if (path.startsWith('crm_sync_runs?select=')) return [{ next_page: 2, next_offset: 4, error_code: 'time_budget' }]
    return null
  })
  const fetcher = vi.fn(async (url: URL) => {
    if (url.pathname.endsWith('/clients')) {
      expect(url.searchParams.get('page')).toBe('2')
      return page(Array.from({ length: 5 }, (_, i) => ({ id: 'client-' + i })), 2, 105)
    }
    expect(url.pathname).toMatch(/\/client-4\/sales$/)
    return new Response(null, { status: 429 })
  })
  await runActiveflowSync('fixture', db, 'fixture', fetcher)
  expect(fetcher.mock.calls).toHaveLength(2)
  expect(db.mock.calls.at(-1)?.[2]).toMatchObject({
    status: 'failed', error_count: 1, error_code: 'crm_rate_limit', next_page: 2, next_offset: 4,
  })
})

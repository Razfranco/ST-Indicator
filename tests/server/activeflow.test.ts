import { expect, test, vi } from 'vitest'
import { fetchActiveflowPage, mapActiveflowLead } from '../../server/activeflow/client.js'
import { handleActiveflowSync, runActiveflowSync } from '../../server/activeflow/handler.js'

test('maps a synthetic documented CRM record to CRM-owned columns only', () => {
  expect(mapActiveflowLead({
    id: 'lead-test', name: 'ליד בדיקה', phone: '0505550123', email: 'synthetic@example.test',
    source: 'form', status: 'new', notes: 'CRM note must not overwrite local work',
  })).toEqual({
    crm_id: 'lead-test', full_name: 'ליד בדיקה', phone: '0505550123', email: 'synthetic@example.test',
    source: 'form', crm_status: 'new',
  })
  expect(() => mapActiveflowLead({ name: 'ללא מזהה' })).toThrow('invalid_record')
})

test('fetches a document-defined read-only page and follows the reported total', async () => {
  const fetcher = vi.fn(async (input: URL | string, init?: RequestInit) => {
    const url = new URL(input)
    expect(url.origin).toBe('https://app.activeflow-crm.com')
    expect(url.pathname).toBe('/api/public/api/leads')
    expect(url.searchParams.get('page')).toBe('2')
    expect(init?.method).toBe('GET')
    expect(new Headers(init?.headers).get('X-API-Key')).toBe('fixture')
    return Response.json({ status: 'success', data: { items: [{ id: 'fixture', name: 'בדיקה' }], page: 2, pageSize: 50, total: 105 } })
  })
  expect(await fetchActiveflowPage('leads', 2, 'fixture', fetcher)).toMatchObject({ more: true })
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

test('a resumed run reads the saved page and processes valid items despite one malformed record', async () => {
  const db = vi.fn(async (path: string, _method?: string, data?: unknown) => {
    if (path.startsWith('crm_sync_runs?select=')) return [{ next_kind: 'clients', next_page: 2, error_code: 'time_budget' }]
    if (path === 'rpc/apply_activeflow_page') {
      expect(data).toEqual({ p_kind: 'clients', p_items: [{
        crm_id: 'client-test', phone: null, email: 'synthetic@example.test', source: null, crm_status: 'active',
      }] })
      return { added: 0, updated: 0, clients_linked: 1, clients_unmatched: 0, error_count: 0 }
    }
    return null
  })
  const fetcher = vi.fn(async (input: URL) => {
    expect(input.pathname).toBe('/api/public/api/clients')
    expect(input.searchParams.get('page')).toBe('2')
    return Response.json({ data: {
      page: 2, pageSize: 50, total: 52,
      items: [{ id: 'client-test', email: 'synthetic@example.test', status: 'active' }, { name: 'invalid' }],
    } })
  })
  await runActiveflowSync('run-fixture', db, 'fixture', fetcher)
  expect(db.mock.calls.at(-1)?.[2]).toMatchObject({ status: 'partial', error_count: 1, clients_linked: 1, error_code: 'items_failed', next_page: null })
})

test('bounds database writes and preserves the same page after a database timeout', async () => {
  const sizes: number[] = []
  const db = vi.fn(async (path: string, _method?: string, data?: unknown) => {
    if (path.startsWith('crm_sync_runs?select=')) return []
    if (path === 'rpc/apply_activeflow_page') {
      const part = (data as { p_items: unknown[] }).p_items.length
      sizes.push(part)
      if (sizes.length === 2) throw Error('database_timeout')
      return { added: part, updated: 0, clients_linked: 0, clients_unmatched: 0, error_count: 0 }
    }
    return null
  })
  const fetcher = async () => Response.json({ data: {
    items: Array.from({ length: 73 }, (_, index) => ({ id: 'lead-' + index, name: 'בדיקה' })),
    page: 1, pageSize: 200, total: 73,
  } })
  await runActiveflowSync('fixture', db, 'fixture', fetcher)
  expect(sizes).toEqual([25, 25])
  expect(db.mock.calls.at(-1)?.[2]).toMatchObject({
    added: 25, error_count: 1, error_code: 'database_timeout', next_kind: 'leads', next_page: 1,
  })
})

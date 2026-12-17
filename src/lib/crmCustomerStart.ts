import type { ActiveflowClient } from '../types/business.types'

export type CrmStartFields = Pick<ActiveflowClient, 'crm_joined_on' | 'crm_joined_on_source'>
type Source = NonNullable<CrmStartFields['crm_joined_on_source']>

export const crmStartLabel: Record<Source, string> = {
  status_change: 'תאריך מעבר ללקוח ב־CRM',
  acquisition_date: 'תאריך הצטרפות ב־CRM',
  paid_sale_date: 'תאריך עסקה שסומנה כשולמה ב־CRM',
}

const priority: Record<Source, number> = { status_change: 0, acquisition_date: 1, paid_sale_date: 2 }

export function preferredCrmStart(records: (Partial<CrmStartFields> | undefined)[]) {
  return records.flatMap(record => {
    const date = record?.crm_joined_on
    const source = record?.crm_joined_on_source
    return date && source ? [{ date, source }] : []
  }).sort((a, b) => priority[a.source] - priority[b.source] || a.date.localeCompare(b.date))[0] ?? null
}

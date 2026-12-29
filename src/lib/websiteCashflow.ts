import type { YearMonthPoint } from './businessStats'
import type { WebsiteOrder } from './useWebsitePurchases'
import { removeVat } from './vat.ts'

const israelMonth = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jerusalem',
  year: 'numeric',
  month: '2-digit',
})

export type WebsiteReceipt = {
  order: WebsiteOrder
  month: string
  paidAt: Date
  adjusted: boolean
  grossCents: number
  netCents: number
  vatCents: number
}

export function websiteReceipts(
  orders: WebsiteOrder[],
  amounts?: ReadonlyMap<string, number>,
): WebsiteReceipt[] {
  const receipts = new Map<string, WebsiteReceipt>()
  for (const order of orders) {
    if (order.status !== 'paid' && order.status !== 'fulfilled') continue
    if (!order.paid_at || !Number.isFinite(order.amount) || order.amount <= 0) continue
    const paidAt = new Date(order.paid_at)
    if (!Number.isFinite(paidAt.getTime())) continue
    const parts = israelMonth.formatToParts(paidAt)
    const year = parts.find((part) => part.type === 'year')!.value
    const month = parts.find((part) => part.type === 'month')!.value
    const grossCents = amounts?.get(order.id) ?? Math.round(order.amount * 100)
    const netCents = Math.round(removeVat(grossCents / 100).net * 100)
    receipts.set(order.id, {
      order, month: year + '-' + month, paidAt, adjusted: amounts?.has(order.id) ?? false,
      grossCents, netCents, vatCents: grossCents - netCents,
    })
  }
  return [...receipts.values()].sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime())
}

export function addWebsiteIncome(months: YearMonthPoint[], receipts: WebsiteReceipt[]) {
  const incomeByMonth = new Map<string, { grossCents: number; netCents: number }>()
  for (const { month, grossCents, netCents } of receipts) {
    const total = incomeByMonth.get(month) ?? { grossCents: 0, netCents: 0 }
    total.grossCents += grossCents
    total.netCents += netCents
    incomeByMonth.set(month, total)
  }
  return months.map((month) => {
    const { grossCents, netCents } = incomeByMonth.get(month.key) ?? { grossCents: 0, netCents: 0 }
    const websiteIncome = netCents / 100
    return {
      ...month,
      websiteGross: grossCents / 100,
      websiteVat: (grossCents - netCents) / 100,
      websiteIncome,
      income: month.income + websiteIncome,
      net: month.net + websiteIncome,
      hasData: month.hasData || websiteIncome > 0,
    }
  })
}

import type { YearMonthPoint } from './businessStats'
import type { WebsiteOrder } from './useWebsitePurchases'

const israelMonth = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jerusalem',
  year: 'numeric',
  month: '2-digit',
})

export type WebsiteReceipt = {
  order: WebsiteOrder
  month: string
  paidAt: Date
}

export function websiteReceipts(orders: WebsiteOrder[]): WebsiteReceipt[] {
  const receipts = new Map<string, WebsiteReceipt>()
  for (const order of orders) {
    if (order.status !== 'paid' && order.status !== 'fulfilled') continue
    if (!order.paid_at || !Number.isFinite(order.amount) || order.amount <= 0) continue
    const paidAt = new Date(order.paid_at)
    if (!Number.isFinite(paidAt.getTime())) continue
    const parts = israelMonth.formatToParts(paidAt)
    const year = parts.find((part) => part.type === 'year')!.value
    const month = parts.find((part) => part.type === 'month')!.value
    receipts.set(order.id, { order, month: year + '-' + month, paidAt })
  }
  return [...receipts.values()].sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime())
}

export function addWebsiteIncome(months: YearMonthPoint[], receipts: WebsiteReceipt[]) {
  const incomeByMonth = new Map<string, number>()
  for (const { month, order } of receipts) {
    incomeByMonth.set(month, (incomeByMonth.get(month) ?? 0) + order.amount)
  }
  return months.map((month) => {
    const websiteIncome = incomeByMonth.get(month.key) ?? 0
    return {
      ...month,
      websiteIncome,
      income: month.income + websiteIncome,
      net: month.net + websiteIncome,
      hasData: month.hasData || websiteIncome > 0,
    }
  })
}

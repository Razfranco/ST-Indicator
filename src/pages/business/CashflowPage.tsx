import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useCustomers } from '../../lib/useCustomers'
import { useCustomerBillings } from '../../lib/useCustomerBillings'
import { useExpenses } from '../../lib/useExpenses'
import { useFixedExpenses } from '../../lib/useFixedExpenses'
import { useWebsitePurchases } from '../../lib/useWebsitePurchases'
import { addWebsiteIncome, websiteReceipts, type WebsiteReceipt } from '../../lib/websiteCashflow'
import { useWebsiteCashflowAmounts } from '../../lib/useWebsiteCashflowAmounts'
import { WebsiteAmountPanel } from './WebsiteAmountPanel'
import { computeYearCashflow, countFixedExpenseOccurrences, monthKeyOf } from '../../lib/businessStats'
import { formatCompact, formatILS } from '../../lib/format'
import { ChevronLeft, ChevronRight, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { PageHeader } from '../../components/page/PageHeader'
import { KpiGrid, KpiTile } from '../../components/page/KpiTile'
import { Skeleton } from '../../components/ui/skeleton'
import { Card } from '../../components/ui/card'
import { Button } from '../../components/ui/button'
import { Badge } from '../../components/ui/badge'
import { Alert, AlertDescription } from '../../components/ui/alert'
import { BillingEditPanel, VatCreditNote } from './BillingEditPanel'
import type { CustomerBilling } from '../../types/business.types'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '../../components/ui/table'

const now = new Date()
const paymentDate = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', dateStyle: 'short' })

export function CashflowPage() {
  const { customers } = useCustomers()
  const { billings, loading: loadingBillings, error: billingsError } = useCustomerBillings()
  const { expenses, loading: loadingExpenses, error: expensesError } = useExpenses()
  const { fixedExpenses, loading: loadingFixed, error: fixedError } = useFixedExpenses()
  const { orders, asOf, loading: loadingWebsite, error: websiteError, refresh: refreshWebsite } = useWebsitePurchases()
  const adjustments = useWebsiteCashflowAmounts(asOf)
  const [editingReceipt, setEditingReceipt] = useState<WebsiteReceipt | null>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const [editingBilling, setEditingBilling] = useState<CustomerBilling | null>(null)

  const [year, setYear] = useState(() => Number(searchParams.get('year')) || now.getFullYear())
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const m = Number(searchParams.get('month'))
    return m >= 1 && m <= 12 ? m - 1 : now.getMonth()
  })

  const loading = loadingBillings || loadingExpenses || loadingFixed || loadingWebsite ||
    (!!asOf && !adjustments.amounts && !adjustments.error)
  const error = billingsError ?? expensesError ?? fixedError

  useEffect(() => {
    const next = new URLSearchParams()
    if (year !== now.getFullYear()) next.set('year', String(year))
    if (selectedMonth !== now.getMonth()) next.set('month', String(selectedMonth + 1))
    setSearchParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, selectedMonth])

  const customerNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const c of customers) map.set(c.id, c.full_name)
    return map
  }, [customers])

  const receipts = useMemo(() => adjustments.amounts
    ? websiteReceipts(orders, adjustments.amounts)
    : [], [orders, adjustments.amounts])
  const months = useMemo(
    () => addWebsiteIncome(computeYearCashflow(billings, expenses, fixedExpenses, year), receipts),
    [billings, expenses, fixedExpenses, year, receipts],
  )
  const selected = months[selectedMonth]

  const selectedMonthKey = `${year}-${String(selectedMonth + 1).padStart(2, '0')}`
  const selectedMonthStart = useMemo(() => new Date(year, selectedMonth, 1), [year, selectedMonth])
  const selectedMonthEnd = useMemo(
    () => new Date(year, selectedMonth + 1, 0, 23, 59, 59, 999),
    [year, selectedMonth],
  )
  const selectedBillings = useMemo(
    () => billings.filter((b) => monthKeyOf(b.billing_month) === selectedMonthKey),
    [billings, selectedMonthKey],
  )
  const selectedBillingsVat = selectedBillings.reduce((sum, b) => sum + Number(b.vat_amount ?? 0), 0)
  const selectedReceipts = receipts.filter((receipt) => receipt.month === selectedMonthKey)
  const selectedExpenses = useMemo(
    () => expenses.filter((e) => monthKeyOf(e.expense_month) === selectedMonthKey),
    [expenses, selectedMonthKey],
  )
  const selectedFixedExpenses = useMemo(
    () =>
      fixedExpenses
        .map((fe) => ({
          expense: fe,
          occurrences: countFixedExpenseOccurrences(fe.start_date, fe.recurrence, selectedMonthStart, selectedMonthEnd),
        }))
        .filter((row) => row.occurrences > 0),
    [fixedExpenses, selectedMonthStart, selectedMonthEnd],
  )

  const maxAbsNet = useMemo(() => Math.max(1, ...months.map((m) => Math.abs(m.net))), [months])
  const yearNet = useMemo(() => months.reduce((sum, m) => sum + m.net, 0), [months])

  if (loading) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-9 w-40" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    )
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertDescription className="text-destructive">{error}</AlertDescription>
      </Alert>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="תזרים"
        description="הכנסות מחיובים ומרכישות האתר (ללא מע״מ), פחות עלויות מסלול והוצאות."
        actions={
          <div className="inline-flex items-center rounded-lg border border-border bg-card shadow-xs">
            <Button variant="ghost" size="icon" aria-label="השנה הקודמת" onClick={() => setYear((y) => y - 1)}><ChevronRight /></Button>
            <span className="min-w-16 text-center text-sm font-semibold tabular-nums">{year}</span>
            <Button variant="ghost" size="icon" aria-label="השנה הבאה" onClick={() => setYear((y) => y + 1)}><ChevronLeft /></Button>
          </div>
        }
      />
      {websiteError && (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center gap-2 text-destructive">
            {orders.length ? 'רכישות האתר מוצגות לפי העדכון האחרון.' : 'רכישות האתר אינן זמינות כרגע ואינן כלולות בסכומים.'}
            <Button variant="outline" size="sm" onClick={() => void refreshWebsite()}>ניסיון נוסף</Button>
          </AlertDescription>
        </Alert>
      )}

      {adjustments.error && (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center gap-2">
            {adjustments.error} {adjustments.amounts ? 'מוצגים הסכומים מהעדכון האחרון.' : 'רכישות האתר אינן כלולות בסכומים.'}
            <Button variant="outline" size="sm" onClick={() => void adjustments.refresh()}>ניסיון נוסף</Button>
          </AlertDescription>
        </Alert>
      )}
      <KpiGrid>
        <KpiTile label={`הכנסות · ${selected.label}`} value={formatILS(selected.income, 2)} tone="positive" icon={<TrendingUp />} />
        <KpiTile label={`עלויות מסלול · ${selected.label}`} value={formatILS(-selected.planCost)} tone={selected.planCost ? 'negative' : 'neutral'} />
        <KpiTile label={`הוצאות · ${selected.label}`} value={formatILS(-selected.expenses)} tone={selected.expenses ? 'negative' : 'neutral'} hint="קבועות + משתנות" icon={<TrendingDown />} />
        <KpiTile label={`תזרים נטו · ${selected.label}`} value={formatILS(selected.net, 2)} tone={selected.net > 0 ? 'positive' : selected.net < 0 ? 'negative' : 'neutral'} icon={<Wallet />} />
      </KpiGrid>

      <Card className="gap-4 p-4 shadow-xs">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">תזרים נטו לפי חודש · {year}</h2>
          <span className="text-xs text-muted-foreground">
            סה״כ שנתי: <span className={`font-semibold tabular-nums ${yearNet > 0 ? 'text-positive' : yearNet < 0 ? 'text-negative' : 'text-foreground'}`} dir="ltr">{formatILS(yearNet)}</span>
          </span>
        </div>
        <div className="grid grid-cols-12 items-stretch gap-1 sm:gap-2" role="group" aria-label="בחירת חודש">
          {months.map((m) => {
            const isSelected = m.monthIndex === selectedMonth
            const pct = m.hasData ? Math.max(3, (Math.abs(m.net) / maxAbsNet) * 100) : 0
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => setSelectedMonth(m.monthIndex)}
                aria-pressed={isSelected}
                title={`${m.label}: ${m.hasData ? formatILS(m.net, 2) : 'אין נתונים'}`}
                aria-label={`${m.label}: ${m.hasData ? formatILS(m.net) : 'אין נתונים'}`}
                className={`group flex flex-col items-stretch gap-1 rounded-md p-1 transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring ${isSelected ? 'bg-accent ring-1 ring-primary/40' : ''}`}
              >
                <div className="flex h-20 items-end justify-center">
                  {m.net > 0 && <span className={`w-full max-w-8 rounded-t-[3px] ${isSelected ? 'bg-positive' : 'bg-positive/55 group-hover:bg-positive/80'}`} style={{ height: `${pct}%` }} />}
                </div>
                <div className="h-px bg-chart-axis/50" />
                <div className="flex h-12 items-start justify-center">
                  {m.net < 0 && <span className={`w-full max-w-8 rounded-b-[3px] ${isSelected ? 'bg-negative' : 'bg-negative/55 group-hover:bg-negative/80'}`} style={{ height: `${pct}%` }} />}
                </div>
                <span className={`text-center text-[11px] sm:text-xs ${isSelected ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>{m.label}</span>
                <span className={`hidden text-center text-[11px] tabular-nums lg:block ${m.net > 0 ? 'text-positive' : m.net < 0 ? 'text-negative' : 'text-muted-foreground'}`} dir="ltr" aria-hidden>
                  {m.hasData ? formatCompact(m.net, '₪') : '—'}
                </span>
              </button>
            )
          })}
        </div>
      </Card>

      <Card className="p-4 shadow-xs">
        <h2 className="mb-3 text-sm font-semibold">
          פירוט · {selected.label} {year}
        </h2>

        <h3 className="mt-2 mb-2 text-xs font-semibold tracking-wide text-muted-foreground">חיובים</h3>
        {selectedBillings.length === 0 ? (
          <p className="py-3 text-center text-sm text-muted-foreground">אין חיובים בחודש זה.</p>
        ) : (
          <div className="mb-4 overflow-x-auto rounded-lg border border-border">
            <Table className="min-w-[860px]">
              <TableHeader className="bg-muted/60">
                <TableRow>
                  <TableHead>לקוח</TableHead>
                  <TableHead>סכום כולל מע״מ</TableHead>
                  <TableHead>ניכוי מע״מ (18%)</TableHead>
                  <TableHead>לתזרים ללא מע״מ</TableHead>
                  <TableHead>עלות מסלול</TableHead>
                  <TableHead>רווח</TableHead>
                  <TableHead>הערה</TableHead>
                  <TableHead><span className="sr-only">פעולות</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {selectedBillings.map((b) => {
                  const profit = b.amount - b.plan_cost
                  return (
                    <TableRow key={b.id}>
                      <TableCell>
                        <Link
                          to={`/business/customers/${b.customer_id}/edit`}
                          className="font-medium text-foreground hover:text-primary"
                        >
                          {customerNameById.get(b.customer_id) ?? 'לקוח לא ידוע'}
                        </Link>
                        {b.is_recurring_monthly && (
                          <Badge variant="outline" className="me-2 border-transparent bg-muted text-muted-foreground">
                            חודשי
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground" dir="ltr">
                        {formatILS(b.amount + Number(b.vat_amount ?? 0), 2)}
                      </TableCell>
                      <TableCell className="text-muted-foreground" dir="ltr">
                        {formatILS(-Number(b.vat_amount ?? 0), 2)}
                      </TableCell>
                      <TableCell className="text-foreground" dir="ltr">
                        {formatILS(b.amount, 2)}
                      </TableCell>
                      <TableCell className="text-muted-foreground" dir="ltr">
                        {formatILS(-b.plan_cost)}
                      </TableCell>
                      <TableCell
                        className={`font-medium ${profit >= 0 ? 'text-positive' : 'text-negative'}`}
                        dir="ltr"
                      >
                        {formatILS(profit)}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{b.billing_note ?? '—'}</TableCell>
                      <TableCell className="text-left">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingBilling(b)}
                          className="text-muted-foreground hover:text-primary"
                        >
                          עריכה
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell className="text-foreground">סה״כ</TableCell>
                  <TableCell className="text-muted-foreground" dir="ltr">
                    {formatILS(selected.income - selected.websiteIncome + selectedBillingsVat, 2)}
                  </TableCell>
                  <TableCell className="text-muted-foreground" dir="ltr">
                    {formatILS(-selectedBillingsVat, 2)}
                  </TableCell>
                  <TableCell className="text-positive" dir="ltr">
                    {formatILS(selected.income - selected.websiteIncome, 2)}
                  </TableCell>
                  <TableCell className="text-muted-foreground" dir="ltr">
                    {formatILS(-selected.planCost)}
                  </TableCell>
                  <TableCell className="text-foreground" dir="ltr">
                    {formatILS(selected.income - selected.websiteIncome - selected.planCost)}
                  </TableCell>
                  <TableCell></TableCell>
                  <TableCell></TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        )}
        <BillingEditPanel
          billing={editingBilling}
          customerName={editingBilling ? customerNameById.get(editingBilling.customer_id) : undefined}
          onClose={() => setEditingBilling(null)}
        />

        <h3 className="mt-2 mb-2 text-xs font-semibold tracking-wide text-muted-foreground">רכישות מהאתר</h3>
        <p className="mb-2 text-xs text-muted-foreground">
          הסכום ללא מע״מ נכלל בתזרים בחודש אישור התשלום, גם בעסקאות בתשלומים.
        </p>
        {selectedReceipts.length === 0 ? (
          <p className="py-3 text-center text-sm text-muted-foreground">
            {websiteError || adjustments.error ? 'לא ניתן לאמת את רכישות האתר בחודש זה.' : 'אין רכישות אתר מאומתות בחודש זה.'}
          </p>
        ) : (
          <div className="mb-4 overflow-x-auto rounded-lg border border-border">
            <Table className="min-w-[860px]">
              <TableHeader className="bg-muted/60">
                <TableRow>
                  <TableHead>מועד תשלום</TableHead>
                  <TableHead>הזמנה</TableHead>
                  <TableHead>לקוח</TableHead>
                  <TableHead>מוצר</TableHead>
                  <TableHead>סכום כולל מע״מ</TableHead>
                  <TableHead>ניכוי מע״מ (18%)</TableHead>
                  <TableHead>לתזרים ללא מע״מ</TableHead>
                  <TableHead><span className="sr-only">פעולות</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {selectedReceipts.map(receipt => {
                  const { order, paidAt, grossCents, vatCents, netCents, adjusted } = receipt
                  return (
                    <TableRow key={order.id}>
                      <TableCell>{paymentDate.format(paidAt)}</TableCell>
                      <TableCell dir="ltr">#{order.order_number}</TableCell>
                      <TableCell>{order.full_name}</TableCell>
                      <TableCell>{order.product_name}</TableCell>
                      <TableCell>
                        <bdi>{formatILS(grossCents / 100, 2)}</bdi>
                        {adjusted && <span className="block text-xs text-muted-foreground">
                          באתר <bdi>{formatILS(order.amount, 2)}</bdi>
                        </span>}
                      </TableCell>
                      <TableCell dir="ltr">{formatILS(-vatCents / 100, 2)}</TableCell>
                      <TableCell dir="ltr">{formatILS(netCents / 100, 2)}</TableCell>
                      <TableCell className="text-left">
                        <Button variant="ghost" size="sm" disabled={!!websiteError || !!adjustments.error}
                          aria-label={`עריכת סכום הזמנה ${order.order_number}`}
                          onClick={() => setEditingReceipt(receipt)}>
                          עריכה
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={4}>סה״כ רכישות מהאתר</TableCell>
                  <TableCell dir="ltr">{formatILS(selected.websiteGross, 2)}</TableCell>
                  <TableCell dir="ltr">{formatILS(-selected.websiteVat, 2)}</TableCell>
                  <TableCell className="text-positive" dir="ltr">{formatILS(selected.websiteIncome, 2)}</TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        )}

        {editingReceipt && <WebsiteAmountPanel receipt={editingReceipt}
          onSave={async (receipt, cents) => {
            if (websiteError || adjustments.error || !receipts.some(r => r.order.id === receipt.order.id)) {
              throw new Error('לא ניתן לאמת את הרכישה כרגע. יש לבדוק את מצב ההזמנה.')
            }
            await adjustments.save(receipt, cents)
          }}
          onClose={() => setEditingReceipt(null)} />}

        <h3 className="mt-2 mb-2 text-xs font-semibold tracking-wide text-muted-foreground">הוצאות קבועות</h3>
        {selectedFixedExpenses.length === 0 ? (
          <p className="py-3 text-center text-sm text-muted-foreground">אין הוצאות קבועות בחודש זה.</p>
        ) : (
          <div className="mb-4 overflow-x-auto rounded-lg border border-border">
            <Table className="min-w-[420px]">
              <TableHeader className="bg-muted/60">
                <TableRow>
                  <TableHead>הוצאה</TableHead>
                  <TableHead>מופעים</TableHead>
                  <TableHead>סה״כ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {selectedFixedExpenses.map(({ expense, occurrences }) => (
                  <TableRow key={expense.id}>
                    <TableCell className="font-medium text-foreground">{expense.expense_name}</TableCell>
                    <TableCell className="text-muted-foreground" dir="ltr">
                      {occurrences}
                    </TableCell>
                    <TableCell className="text-destructive" dir="ltr">
                      {formatILS(-occurrences * expense.amount, 2)}
                      <VatCreditNote amount={occurrences * expense.amount} vat={occurrences * Number(expense.vat_amount ?? 0)} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <h3 className="mt-2 mb-2 text-xs font-semibold tracking-wide text-muted-foreground">הוצאות משתנות</h3>
        {selectedExpenses.length === 0 ? (
          <p className="py-3 text-center text-sm text-muted-foreground">אין הוצאות משתנות בחודש זה.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table className="min-w-[420px]">
              <TableHeader className="bg-muted/60">
                <TableRow>
                  <TableHead>הוצאה</TableHead>
                  <TableHead>סכום</TableHead>
                  <TableHead>הערה</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {selectedExpenses.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="font-medium text-foreground">{e.expense_name}</TableCell>
                    <TableCell className="text-destructive" dir="ltr">
                      {formatILS(-e.amount, 2)}
                      <VatCreditNote amount={e.amount} vat={e.vat_amount} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">{e.note}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </div>
  )
}

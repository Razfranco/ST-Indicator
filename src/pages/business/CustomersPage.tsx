import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarClock, CircleSlash, Plus, ShieldOff, Users } from 'lucide-react'
import { useCustomers } from '../../lib/useCustomers'
import { useCustomerBillings } from '../../lib/useCustomerBillings'
import { getCustomerAlerts, getEffectiveStatus, daysUntil, needsAccessRemoval } from '../../lib/businessStats'
import { SortHeader, CardField } from '../../components/BusinessFormControls'
import { PageHeader } from '../../components/page/PageHeader'
import { FilterBar, FilterInput, FilterSearch, FilterSelect } from '../../components/page/FilterBar'
import { KpiGrid, KpiTile } from '../../components/page/KpiTile'
import { formatDate } from '../../lib/format'
import type { SortDir } from '../../components/BusinessFormControls'
import { Card } from '../../components/ui/card'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Alert, AlertDescription } from '../../components/ui/alert'
import { Skeleton } from '../../components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import { EmptyState } from '../../components/EmptyState'
import type { Customer, CustomerEffectiveStatus } from '../../types/business.types'
import { isRowOpenClick } from '../../lib/rowClick'

const statusClass: Record<CustomerEffectiveStatus, string> = {
  active: 'bg-primary/10 text-primary',
  paused: 'bg-warning-subtle text-warning',
  cancelled: 'bg-destructive/10 text-destructive',
  expired: 'bg-rose-100 text-rose-800',
}

const statusLabel: Record<CustomerEffectiveStatus, string> = {
  active: 'פעיל',
  paused: 'מושהה',
  cancelled: 'מבוטל',
  expired: 'מנוי פג',
}

const STATUSES: CustomerEffectiveStatus[] = ['active', 'expired', 'paused', 'cancelled']

/** תווית סטטוס לתצוגה — ללקוח מוקפא (עם נתוני הקפאה שמורים) מציגה גם את כמות הימים הקפואים */
function statusDisplayLabel(effectiveStatus: CustomerEffectiveStatus, customer: Customer): string {
  if (effectiveStatus === 'paused' && customer.frozen_remaining_days != null) {
    return `מוקפא — ${customer.frozen_remaining_days} ימים`
  }
  return statusLabel[effectiveStatus]
}

type AlertFilter = '' | 'has' | 'none' | 'removal'

type SortField = 'full_name' | 'status' | 'plan' | 'period' | 'subscription_end_date' | 'mentor'

/** צבע שם המסלול לפי סוג המסלול (טקסט חופשי, הכלה case-insensitive בעברית/אנגלית) */
/** רקע עדין + פס צד לשורה שדורשת טיפול */
function rowTone(needsRemoval: boolean, hasAlert: boolean): string {
  if (needsRemoval) return 'bg-destructive/[0.04] shadow-[inset_-3px_0_0_var(--color-destructive)]'
  if (hasAlert) return 'bg-warning-subtle shadow-[inset_-3px_0_0_var(--warning)]'
  return ''
}

function daysLabel(days: number): string {
  if (days < 0) return `פג לפני ${-days}`
  if (days === 0) return 'היום'
  return String(days)
}

function daysTone(days: number): string {
  if (days < 0) return 'text-destructive'
  if (days <= 7) return 'text-warning'
  return 'text-muted-foreground'
}

function planColorClass(plan: string): string {
  const p = plan.toLowerCase()
  if (p.includes('גולד') || p.includes('gold')) return 'text-warning'
  if (p.includes('סילבר') || p.includes('silver')) return 'text-stone-600'
  if (p.includes('פלטינום') || p.includes('platinum')) return 'text-info'
  return 'text-foreground'
}

export function CustomersPage() {
  const { customers, loading, error } = useCustomers()
  const { billings } = useCustomerBillings()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()

  const [nameFilter, setNameFilter] = useState(searchParams.get('name') ?? '')
  const [statusFilter, setStatusFilter] = useState<CustomerEffectiveStatus | ''>(
    (searchParams.get('status') as CustomerEffectiveStatus | '') ?? '',
  )
  const [planFilter, setPlanFilter] = useState(searchParams.get('plan') ?? '')
  const [periodFilter, setPeriodFilter] = useState(searchParams.get('period') ?? '')
  const [mentorFilter, setMentorFilter] = useState(searchParams.get('mentor') ?? '')
  const [fromDate, setFromDate] = useState(searchParams.get('from') ?? '')
  const [toDate, setToDate] = useState(searchParams.get('to') ?? '')
  const [alertFilter, setAlertFilter] = useState<AlertFilter>((searchParams.get('alert') as AlertFilter) ?? '')

  const [sortField, setSortField] = useState<SortField | null>((searchParams.get('sort') as SortField) ?? null)
  const [sortDir, setSortDir] = useState<SortDir>((searchParams.get('dir') as SortDir) ?? 'asc')

  useEffect(() => {
    const next = new URLSearchParams()
    if (nameFilter) next.set('name', nameFilter)
    if (statusFilter) next.set('status', statusFilter)
    if (planFilter) next.set('plan', planFilter)
    if (periodFilter) next.set('period', periodFilter)
    if (mentorFilter) next.set('mentor', mentorFilter)
    if (fromDate) next.set('from', fromDate)
    if (toDate) next.set('to', toDate)
    if (alertFilter) next.set('alert', alertFilter)
    if (sortField) next.set('sort', sortField)
    if (sortField) next.set('dir', sortDir)
    setSearchParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nameFilter, statusFilter, planFilter, periodFilter, mentorFilter, fromDate, toDate, alertFilter, sortField, sortDir])

  const activeCount = useMemo(
    () => customers.filter((c) => getEffectiveStatus(c) === 'active').length,
    [customers],
  )
  const expiredCount = useMemo(
    () => customers.filter((c) => getEffectiveStatus(c) === 'expired').length,
    [customers],
  )

  const planOptions = useMemo(() => Array.from(new Set(customers.map((c) => c.plan).filter(Boolean))).sort(), [customers])
  const periodOptions = useMemo(
    () => Array.from(new Set(customers.map((c) => c.period).filter(Boolean))).sort(),
    [customers],
  )
  const mentorOptions = useMemo(
    () => Array.from(new Set(customers.map((c) => c.mentor).filter(Boolean))).sort(),
    [customers],
  )

  const enriched = useMemo(
    () =>
      customers.map((c) => ({
        customer: c,
        alerts: getCustomerAlerts(c, billings),
        days: daysUntil(c.subscription_end_date),
        effectiveStatus: getEffectiveStatus(c),
        needsRemoval: needsAccessRemoval(c),
      })),
    [customers, billings],
  )

  const filtered = useMemo(() => {
    return enriched.filter(({ customer: c, alerts, effectiveStatus, needsRemoval }) => {
      if (nameFilter) {
        const q = nameFilter.trim().toLowerCase()
        const digits = q.replace(/\D/g, '')
        const hit = c.full_name.toLowerCase().includes(q)
          || (digits.length > 2 && c.phone.replace(/\D/g, '').includes(digits))
          || (c.tv_username ?? '').toLowerCase().includes(q)
          || (c.discord_username ?? '').toLowerCase().includes(q)
        if (!hit) return false
      }
      if (statusFilter && effectiveStatus !== statusFilter) return false
      if (planFilter && c.plan !== planFilter) return false
      if (periodFilter && c.period !== periodFilter) return false
      if (mentorFilter && c.mentor !== mentorFilter) return false
      if (fromDate && c.subscription_end_date < fromDate) return false
      if (toDate && c.subscription_end_date > toDate) return false
      const hasAlert = alerts.expiringSoon || alerts.billingDueSoon
      if (alertFilter === 'has' && !hasAlert) return false
      if (alertFilter === 'none' && hasAlert) return false
      if (alertFilter === 'removal' && !needsRemoval) return false
      return true
    })
  }, [enriched, nameFilter, statusFilter, planFilter, periodFilter, mentorFilter, fromDate, toDate, alertFilter])

  const sorted = useMemo(() => {
    if (!sortField) return filtered
    const copy = [...filtered]
    copy.sort((a, b) => {
      let cmp = 0
      switch (sortField) {
        case 'full_name':
          cmp = a.customer.full_name.localeCompare(b.customer.full_name, 'he')
          break
        case 'status':
          cmp = statusLabel[a.effectiveStatus].localeCompare(statusLabel[b.effectiveStatus], 'he')
          break
        case 'plan':
          cmp = a.customer.plan.localeCompare(b.customer.plan, 'he')
          break
        case 'period':
          cmp = a.customer.period.localeCompare(b.customer.period, 'he')
          break
        case 'subscription_end_date':
          cmp = a.customer.subscription_end_date.localeCompare(b.customer.subscription_end_date)
          break
        case 'mentor':
          cmp = a.customer.mentor.localeCompare(b.customer.mentor, 'he')
          break
      }
      return sortDir === 'asc' ? cmp : -cmp
    })
    return copy
  }, [filtered, sortField, sortDir])

  function toggleSort(field: SortField) {
    if (field === sortField) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortDir('asc')
    }
  }

  const expiringCount = enriched.filter((e) => e.alerts.expiringSoon || e.alerts.billingDueSoon).length
  const removalCount = enriched.filter((e) => e.needsRemoval).length
  const activeFilters = [nameFilter, statusFilter, planFilter, periodFilter, mentorFilter, fromDate, toDate, alertFilter].filter(Boolean).length
  function clearFilters() {
    setNameFilter(''); setStatusFilter(''); setPlanFilter(''); setPeriodFilter(''); setMentorFilter(''); setFromDate(''); setToDate(''); setAlertFilter('')
  }
  const toggleStatus = (s: CustomerEffectiveStatus) => { setAlertFilter(''); setStatusFilter(statusFilter === s ? '' : s) }
  const toggleAlert = (a: AlertFilter) => { setStatusFilter(''); setAlertFilter(alertFilter === a ? '' : a) }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="מנויי אינדיקטור"
        count={customers.length}
        description="כל מנויי האינדיקטור, מועדי סיום ומי צריך טיפול."
        actions={<Button size="lg" render={<Link to="/business/customers/new" />}><Plus />לקוח חדש</Button>}
      />

      <KpiGrid>
        <KpiTile label="מנויים פעילים" value={activeCount} tone="positive" icon={<Users />} loading={loading} active={statusFilter === 'active'} onClick={() => toggleStatus('active')} />
        <KpiTile label="מסתיימים / חיוב קרוב" value={expiringCount} tone={expiringCount ? 'alert' : 'neutral'} icon={<CalendarClock />} loading={loading} active={alertFilter === 'has'} onClick={() => toggleAlert('has')} />
        <KpiTile label="להסרת גישה" value={removalCount} tone={removalCount ? 'alert' : 'neutral'} icon={<ShieldOff />} loading={loading} active={alertFilter === 'removal'} onClick={() => toggleAlert('removal')} />
        <KpiTile label="מנוי פג" value={expiredCount} tone={expiredCount ? 'negative' : 'neutral'} icon={<CircleSlash />} loading={loading} active={statusFilter === 'expired'} onClick={() => toggleStatus('expired')} />
      </KpiGrid>

      {error && (
        <Alert variant="destructive">
          <AlertDescription className="text-destructive">{error}</AlertDescription>
        </Alert>
      )}

      <FilterBar active={activeFilters} onClear={clearFilters} summary={activeFilters ? `מוצגים ${sorted.length} מתוך ${customers.length}` : undefined} more={<>
        <FilterSelect label="סטטוס" value={statusFilter} onChange={(v) => setStatusFilter(v as CustomerEffectiveStatus | '')} options={STATUSES.map((s) => ({ value: s, label: statusLabel[s] }))} />
        <FilterSelect label="מסלול" value={planFilter} onChange={setPlanFilter} options={planOptions.map((p) => ({ value: p, label: p }))} />
        <FilterSelect label="תקופה" value={periodFilter} onChange={setPeriodFilter} options={periodOptions.map((p) => ({ value: p, label: p }))} />
        <FilterSelect label="מנטור" value={mentorFilter} onChange={setMentorFilter} options={mentorOptions.map((m) => ({ value: m, label: m }))} />
        <FilterSelect label="התראות" value={alertFilter} onChange={(v) => setAlertFilter(v as AlertFilter)} options={[{ value: 'has', label: 'עם התראה' }, { value: 'removal', label: 'להסרת גישה' }, { value: 'none', label: 'בלי התראה' }]} />
        <FilterInput type="date" label="סיום מ-" value={fromDate} onChange={setFromDate} />
        <FilterInput type="date" label="עד" value={toDate} onChange={setToDate} />
        </>}>
        <FilterSearch value={nameFilter} onChange={setNameFilter} placeholder="חיפוש שם, טלפון או משתמש" />
      </FilterBar>

      {loading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      ) : sorted.length === 0 ? (
        <EmptyState
          icon={Users}
          title={activeFilters ? 'לא נמצאו מנויים לסינון הזה' : 'אין מנויים עדיין'}
          description={activeFilters ? 'נסה/י לשנות או לנקות את הסינון.' : 'כל מנוי שתוסיף/י יופיע כאן עם מועד הסיום והתראות.'}
          action={activeFilters
            ? <Button variant="outline" onClick={clearFilters}>נקה סינון</Button>
            : <Button render={<Link to="/business/customers/new" />}><Plus />הוספת מנוי ראשון</Button>}
        />
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:hidden">
            {sorted.map(({ customer: c, alerts, days, effectiveStatus, needsRemoval }) => (
              <CustomerCard
                key={c.id}
                customer={c}
                alerts={alerts}
                days={days}
                effectiveStatus={effectiveStatus}
                needsRemoval={needsRemoval}
              />
            ))}
          </div>

          <Card className="hidden overflow-hidden p-0 shadow-xs sm:block">
            <Table className="min-w-[1000px]">
              <TableHeader className="bg-muted/60">
                <TableRow className="hover:bg-transparent">
                  <SortHeader label="שם מלא" field="full_name" current={sortField} dir={sortDir} onClick={toggleSort} />
                  <SortHeader label="סטטוס" field="status" current={sortField} dir={sortDir} onClick={toggleSort} />
                  <TableHead>טלפון</TableHead>
                  <TableHead>TradingView</TableHead>
                  <TableHead>Discord</TableHead>
                  <SortHeader label="מסלול" field="plan" current={sortField} dir={sortDir} onClick={toggleSort} />
                  <SortHeader label="תקופה" field="period" current={sortField} dir={sortDir} onClick={toggleSort} />
                  <SortHeader
                    label="סיום מנוי"
                    field="subscription_end_date"
                    current={sortField}
                    dir={sortDir}
                    onClick={toggleSort}
                  />
                  <SortHeader
                    label="ימים לסיום"
                    field="subscription_end_date"
                    current={sortField}
                    dir={sortDir}
                    onClick={toggleSort}
                  />
                  <SortHeader label="מנטור" field="mentor" current={sortField} dir={sortDir} onClick={toggleSort} />
                  <TableHead>התראות</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map(({ customer: c, alerts, days, effectiveStatus, needsRemoval }) => {
                  const hasAlert = alerts.expiringSoon || alerts.billingDueSoon
                  return (
                    <TableRow
                      key={c.id}
                      onClick={(e) => { if (isRowOpenClick(e)) navigate(`/business/customers/${c.id}/edit`) }}
                      className={`cursor-pointer ${rowTone(needsRemoval, hasAlert)}`}
                    >
                      <TableCell>
                        <Link to={`/business/customers/${c.id}/edit`} className="font-medium text-foreground">
                          {c.full_name}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={`border-transparent ${statusClass[effectiveStatus]}`}>
                          {statusDisplayLabel(effectiveStatus, c)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground" dir="ltr" style={{ textAlign: 'right' }}>
                        {c.phone || '—'}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        <bdi>{c.tv_username?.trim() || '—'}</bdi>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        <bdi>{c.discord_username?.trim() || '—'}</bdi>
                      </TableCell>
                      <TableCell className={`font-medium ${planColorClass(c.plan)}`}>{c.plan}</TableCell>
                      <TableCell className="text-muted-foreground">{c.period || '—'}</TableCell>
                      <TableCell className="text-muted-foreground">{formatDate(c.subscription_end_date)}</TableCell>
                      <TableCell className={`font-medium ${daysTone(days)}`}>{daysLabel(days)}</TableCell>
                      <TableCell className="text-muted-foreground">{c.mentor || '—'}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {needsRemoval && (
                            <Badge variant="outline" className="border-transparent bg-destructive/10 text-destructive">
                              להסרת גישה
                            </Badge>
                          )}
                          {alerts.expiringSoon && (
                            <Badge variant="outline" className="border-transparent bg-warning-subtle text-warning">
                              מנוי מסתיים
                            </Badge>
                          )}
                          {alerts.billingDueSoon && (
                            <Badge variant="outline" className="border-transparent bg-warning-subtle text-warning">
                              חיוב קרוב
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
    </div>
  )
}

function CustomerCard({
  customer: c,
  alerts,
  days,
  effectiveStatus,
  needsRemoval,
}: {
  customer: Customer
  alerts: { expiringSoon: boolean; billingDueSoon: boolean }
  days: number
  effectiveStatus: CustomerEffectiveStatus
  needsRemoval: boolean
}) {
  const hasAlert = alerts.expiringSoon || alerts.billingDueSoon
  return (
    <Card className={`relative gap-2 p-3 shadow-xs ${rowTone(needsRemoval, hasAlert)}`}>
      <div className="flex items-center justify-between gap-2">
        <Link to={`/business/customers/${c.id}/edit`} className="font-medium text-foreground after:absolute after:inset-0">
          {c.full_name}
        </Link>
        <Badge variant="outline" className={`border-transparent ${statusClass[effectiveStatus]}`}>
          {statusDisplayLabel(effectiveStatus, c)}
        </Badge>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
        <CardField label="טלפון">
          <span dir="ltr">{c.phone}</span>
        </CardField>
        <CardField label="מסלול">
          <span className={planColorClass(c.plan)}>{c.plan}</span>
        </CardField>
        <CardField label="TradingView">
          <bdi className="break-all">{c.tv_username?.trim() || '—'}</bdi>
        </CardField>
        <CardField label="Discord">
          <bdi className="break-all">{c.discord_username?.trim() || '—'}</bdi>
        </CardField>
        <CardField label="תקופה">{c.period}</CardField>
        <CardField label="מנטור">{c.mentor}</CardField>
        <CardField label="סיום מנוי">{formatDate(c.subscription_end_date)}</CardField>
        <CardField label="ימים לסיום"><span className={daysTone(days)}>{daysLabel(days)}</span></CardField>
      </div>

      {(needsRemoval || hasAlert) && (
        <div className="flex flex-wrap gap-1 border-t border-border pt-2">
          {needsRemoval && (
            <Badge variant="outline" className="border-transparent bg-destructive/10 text-destructive">
              להסרת גישה
            </Badge>
          )}
          {alerts.expiringSoon && (
            <Badge variant="outline" className="border-transparent bg-warning-subtle text-warning">
              מנוי מסתיים
            </Badge>
          )}
          {alerts.billingDueSoon && (
            <Badge variant="outline" className="border-transparent bg-warning-subtle text-warning">
              חיוב קרוב
            </Badge>
          )}
        </div>
      )}
    </Card>
  )
}

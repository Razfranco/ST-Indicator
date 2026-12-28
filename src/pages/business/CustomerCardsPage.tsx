import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Users } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { crmStartLabel } from '../../lib/crmCustomerStart'
import { formatDate } from '../../lib/format'
import { customerCards, type CustomerCardSources } from '../../lib/customerCards'
import { getEffectiveStatus } from '../../lib/businessStats'
import { usePeopleDirectory, useWebsiteLinkSync } from '../../lib/usePeople'
import { useWebsitePurchases } from '../../lib/useWebsitePurchases'
import { useWebsiteTrialOutcomes } from '../../lib/useWebsiteTrialOutcomes'
import { CourseTrialStatus } from './CourseTrialStatus'
import { readAllPages } from '../../lib/supabasePages'
import { PageHeader } from '../../components/page/PageHeader'
import { FilterBar, FilterSearch, FilterSelect } from '../../components/page/FilterBar'
import { Card } from '../../components/ui/card'
import { Badge } from '../../components/ui/badge'
import { Alert, AlertDescription } from '../../components/ui/alert'
import { Skeleton } from '../../components/ui/skeleton'
import { EmptyState } from '../../components/EmptyState'
import { ActiveflowSyncControl } from './ActiveflowSyncControl'

type Purchases = Pick<CustomerCardSources, 'subscriptions' | 'enrollments' | 'cohorts' | 'crmClients' | 'tracks'>

const indicatorStatusLabel = {
  active: 'לקוח פעיל',
  former: 'לקוח עבר',
  unknown: 'סטטוס מנוי לא ידוע',
}

export function CustomerCardsPage() {
  const directory = usePeopleDirectory()
  const website = useWebsitePurchases()
  const { outcomes, error: outcomeError } = useWebsiteTrialOutcomes(website.asOf)
  const byOrder = useMemo(() => new Map(website.trials.map(t => [t.order_id, t])), [website.trials])
  useWebsiteLinkSync(website.orders, website.trials, directory.links, directory.reload)
  const [data, setData] = useState<Purchases | null>(null)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [productFilter, setProductFilter] = useState('')
  const [syncVersion, setSyncVersion] = useState(0)
  const onSync = useCallback(() => {
    setSyncVersion(version => version + 1)
    void directory.reload()
  }, [directory.reload])

  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    void Promise.all([
      readAllPages((from, to) => supabase.from('customers')
        .select('id,status,subscription_end_date,frozen_remaining_days').order('id').range(from, to).abortSignal(signal)),
      readAllPages((from, to) => supabase.from('course_enrollments')
        .select('id,student_id,cohort_id').order('id').range(from, to).abortSignal(signal)),
      readAllPages((from, to) => supabase.from('course_cohorts')
        .select('id,course_type').order('id').range(from, to).abortSignal(signal)),
      readAllPages((from, to) => supabase.from('activeflow_clients')
        .select('id:crm_id,purchased_products,crm_joined_on,crm_joined_on_source').or('paid_purchase_verified.eq.true,closed_deal_verified.eq.true')
        .order('crm_id').range(from, to).abortSignal(signal)),
      readAllPages((from, to) => supabase.rpc('customer_card_tracks').order('id').range(from, to).abortSignal(signal)),
    ]).then(([subscriptions, enrollments, cohorts, crmClients, tracks]) => {
      if (signal.aborted) return
      setError('')
      setData({
        subscriptions: subscriptions.map(sub => ({ id: sub.id, active: getEffectiveStatus(sub) === 'active' || (sub.status === 'paused' && sub.frozen_remaining_days != null) })),
        enrollments, cohorts, crmClients, tracks,
      })
    }).catch((cause: Error) => {
      if (!signal.aborted) setError(cause.message)
    })
    return () => controller.abort()
  }, [syncVersion])

  const cards = useMemo(() => data ? customerCards({
    ...data, people: directory.people, links: directory.links, orders: website.orders,
  }) : [], [data, directory.people, directory.links, website.orders])
  const productOptions = useMemo(() => [...new Set(cards.flatMap(card => card.products.map(p => p.label)))]
    .sort((a, b) => a.localeCompare(b, 'he')).map(label => ({ value: label, label })), [cards])
  const query = search.trim().toLocaleLowerCase('he')
  const queryDigits = query.replace(/\D/g, '').replace(/^972/, '0')
  const rows = cards.filter(({ person, products }) =>
    (!productFilter || products.some(product => product.label === productFilter)) &&
    (!query || person.full_name.toLocaleLowerCase('he').includes(query) ||
      person.email?.toLowerCase().includes(query) ||
      (queryDigits.length >= 3 && person.phone_key?.includes(queryDigits))),
  )
  const filters = Number(!!query) + Number(!!productFilter)
  const loading = directory.loading || website.loading || (!data && !error)
  const pageError = error || directory.error

  return <div className="flex flex-col gap-5">
    <PageHeader title="כרטיסי לקוח" count={loading || pageError ? undefined : cards.length}
      actions={<ActiveflowSyncControl onComplete={onSync} />} />
    {(website.error || outcomeError) && <Alert><AlertDescription>{website.error || outcomeError}</AlertDescription></Alert>}
    <FilterBar active={filters} onClear={() => { setSearch(''); setProductFilter('') }}
      summary={filters && !loading ? `מוצגים ${rows.length} מתוך ${cards.length}` : undefined}>
      <FilterSearch value={search} onChange={setSearch} placeholder="חיפוש שם, טלפון או מייל" className="sm:w-80" />
      <FilterSelect label="מוצר" value={productFilter} onChange={setProductFilter} options={productOptions} />
    </FilterBar>
    {pageError ? <Alert variant="destructive"><AlertDescription>{pageError}</AlertDescription></Alert>
      : loading ? <Skeleton className="h-48 w-full rounded-xl" />
      : !rows.length ? <EmptyState icon={Users} title={cards.length ? 'לא נמצאו לקוחות לפי הסינון' : 'אין כרטיסי לקוח'} />
      : <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {rows.map(({ person, products, crmStart, courseOrders }) => <li key={person.id} className="min-w-0">
          <Card className="h-full gap-3 p-4 shadow-xs">
            <div>
              <Link className="font-semibold hover:underline" to={'/business/people/' + person.id}>{person.full_name}</Link>
              {(person.phone_key || person.email) && <p className="mt-0.5 break-all text-sm text-muted-foreground">
                {[person.phone_key, person.email].filter(Boolean).map(contact => <bdi key={contact} className="me-2">{contact}</bdi>)}
              </p>}
            </div>
            {crmStart && <p className="text-sm text-muted-foreground">
              {crmStartLabel[crmStart.source]} · <time dateTime={crmStart.date}>{formatDate(crmStart.date)}</time>
            </p>}
            {!products.length && <p className="text-sm text-muted-foreground">מוצר טרם זוהה ב־CRM</p>}
            <ul aria-label="מוצרים" className="flex flex-wrap gap-1.5">
              {products.map(product => <li key={product.label}>
                <Badge variant="outline">
                  {product.label}{product.indicatorStatus && ` · ${indicatorStatusLabel[product.indicatorStatus]}`}
                </Badge>
              </li>)}
            </ul>
            {courseOrders.map(order => (
              <div key={order.id} className="space-y-1 border-t pt-2">
                {courseOrders.length > 1 && <p className="text-xs text-muted-foreground">
                  {order.product_name} · הזמנה #{order.order_number}
                </p>}
                <CourseTrialStatus trial={byOrder.get(order.id)} outcomes={outcomes} />
              </div>
            ))}
          </Card>
        </li>)}
      </ul>}
  </div>
}

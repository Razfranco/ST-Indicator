import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Users } from 'lucide-react'
import { usePeopleDirectory, useWebsiteLinkSync, sourceLabel } from '../../lib/usePeople'
import { useWebsitePurchases } from '../../lib/useWebsitePurchases'
import { personPhoneKey } from '../../lib/personKeys'
import { Card } from '../../components/ui/card'
import { Badge } from '../../components/ui/badge'
import { Alert, AlertDescription } from '../../components/ui/alert'
import { Skeleton } from '../../components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import { EmptyState } from '../../components/EmptyState'
import { FilterField, filterInputClass } from '../../components/BusinessFormControls'
import type { PersonLink } from '../../types/people.types'

const SOURCE_ORDER: PersonLink['source_type'][] = ['customer', 'website_order', 'student', 'website_trial', 'lead', 'crm_lead']

export function PeoplePage() {
  const { people, links, suggestions, loading, error, reload } = usePeopleDirectory()
  const { orders, trials } = useWebsitePurchases()
  useWebsiteLinkSync(orders, trials, links, reload)
  const [query, setQuery] = useState('')
  const [source, setSource] = useState<PersonLink['source_type'] | ''>('')

  const linksByPerson = useMemo(() => {
    const map = new Map<string, PersonLink[]>()
    for (const l of links) map.set(l.person_id, [...(map.get(l.person_id) ?? []), l])
    return map
  }, [links])

  const pendingReview = links.filter(l => l.method === 'auto' && !l.reviewed_at).length + suggestions.length

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const digits = query.replace(/\D/g, '')
    const phoneNeedle = digits.length >= 3 ? (digits.startsWith('972') ? '0' + digits.slice(3) : digits) : ''
    return people.filter(p => {
      const own = linksByPerson.get(p.id) ?? []
      if (source && !own.some(l => l.source_type === source)) return false
      if (!q) return true
      return p.full_name.toLowerCase().includes(q) || (p.email ?? '').toLowerCase().includes(q) ||
        own.some(l => (l.source_name ?? '').toLowerCase().includes(q) || (l.source_email ?? '').toLowerCase().includes(q) ||
          (!!phoneNeedle && (personPhoneKey(l.source_phone) ?? '').includes(phoneNeedle)))
    })
  }, [people, linksByPerson, query, source])

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-xl font-semibold">אנשים ({rows.length})</h2>
        {pendingReview > 0 && (
          <Link to="/business/people/review" className="rounded-full bg-orange-100 px-3 py-1 text-sm font-medium text-orange-800">
            {pendingReview} שיוכים לבדיקה
          </Link>
        )}
      </div>

      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      <Card className="grid grid-cols-1 gap-3 p-3 shadow-sm sm:grid-cols-2">
        <FilterField label="חיפוש לפי שם, טלפון או מייל">
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} className={filterInputClass} />
        </FilterField>
        <FilterField label="מקור">
          <select value={source} onChange={e => setSource(e.target.value as PersonLink['source_type'] | '')} className={filterInputClass}>
            <option value="">הכל</option>
            {SOURCE_ORDER.map(s => <option key={s} value={s}>{sourceLabel[s]}</option>)}
          </select>
        </FilterField>
      </Card>

      {loading ? (
        <div className="flex flex-col gap-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-xl" />)}</div>
      ) : rows.length === 0 ? (
        <EmptyState icon={Users} title="אין אנשים להצגה" description={people.length ? 'נסו לשנות את החיפוש.' : 'אחרי הרצת מיגרציה 0030 והשיוך הראשוני, כל הלידים, הלקוחות והתלמידים יופיעו כאן.'} />
      ) : (
        <Card className="overflow-x-auto p-0 shadow-sm">
          <Table className="min-w-[640px]">
            <TableHeader className="bg-muted">
              <TableRow>
                <TableHead>שם</TableHead>
                <TableHead>טלפון</TableHead>
                <TableHead>רשומות</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(p => {
                const own = linksByPerson.get(p.id) ?? []
                const phones = [...new Set(own.map(l => l.source_phone).filter(Boolean))]
                const counts = SOURCE_ORDER.map(s => [s, own.filter(l => l.source_type === s).length] as const).filter(([, n]) => n)
                const needsReview = own.some(l => l.method === 'auto' && !l.reviewed_at)
                return (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium">
                      <Link to={'/business/people/' + p.id} className="hover:underline">{p.full_name}</Link>
                      {needsReview && <Badge variant="outline" className="ms-2 border-transparent bg-orange-100 text-orange-800">לבדיקה</Badge>}
                    </TableCell>
                    <TableCell dir="ltr" className="text-muted-foreground">{phones.join(' · ') || '—'}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {counts.map(([s, n]) => (
                          <Badge key={s} variant="outline" className="border-transparent bg-muted text-muted-foreground">
                            {sourceLabel[s]}{n > 1 ? ` ×${n}` : ''}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  )
}

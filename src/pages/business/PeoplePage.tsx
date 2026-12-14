import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronLeft, Link2, Users } from 'lucide-react'
import { usePeopleDirectory, useWebsiteLinkSync, sourceLabel } from '../../lib/usePeople'
import { useWebsitePurchases } from '../../lib/useWebsitePurchases'
import { personPhoneKey } from '../../lib/personKeys'
import { Card } from '../../components/ui/card'
import { Badge } from '../../components/ui/badge'
import { Alert, AlertDescription } from '../../components/ui/alert'
import { Skeleton } from '../../components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import { EmptyState } from '../../components/EmptyState'
import { Button } from '../../components/ui/button'
import { PageHeader } from '../../components/page/PageHeader'
import { FilterBar, FilterSearch, FilterSelect } from '../../components/page/FilterBar'
import type { PersonLink } from '../../types/people.types'
import { isRowOpenClick } from '../../lib/rowClick'

const SOURCE_ORDER: PersonLink['source_type'][] = ['customer', 'website_order', 'student', 'website_trial', 'lead', 'crm_lead', 'crm_client']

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

  const navigate = useNavigate()
  const activeFilters = [query, source].filter(Boolean).length

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="אנשים"
        count={people.length}
        description="כל אדם פעם אחת — עם הלידים, המנויים, הרכישות והקורסים שלו."
        actions={pendingReview > 0 && (
          <Button variant="outline" size="lg" render={<Link to="/business/people/review" />}>
            <Link2 />שיוכים לבדיקה
            <span className="rounded-full bg-warning-subtle px-1.5 text-xs font-semibold text-warning tabular-nums">{pendingReview}</span>
          </Button>
        )}
      />

      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      <FilterBar active={activeFilters} onClear={() => { setQuery(''); setSource('') }} summary={activeFilters ? `מוצגים ${rows.length} מתוך ${people.length}` : undefined}>
        <FilterSearch value={query} onChange={setQuery} placeholder="חיפוש שם, טלפון או מייל" className="sm:w-80" />
        <FilterSelect label="מקור" value={source} onChange={(v) => setSource(v as PersonLink['source_type'] | '')} options={SOURCE_ORDER.map((s) => ({ value: s, label: sourceLabel[s] }))} />
      </FilterBar>

      {loading ? (
        <div className="flex flex-col gap-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}</div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Users}
          title={people.length ? 'לא נמצאו אנשים' : 'אין אנשים עדיין'}
          description={people.length ? 'נסו לשנות את החיפוש או המקור.' : 'אחרי השיוך הראשוני, כל הלידים, הלקוחות והתלמידים יופיעו כאן.'}
          action={activeFilters ? <Button variant="outline" onClick={() => { setQuery(''); setSource('') }}>נקה סינון</Button> : undefined}
        />
      ) : (
        <Card className="overflow-hidden p-0 shadow-xs">
          <Table>
            <TableHeader className="bg-muted/60">
              <TableRow className="hover:bg-transparent">
                <TableHead>שם</TableHead>
                <TableHead className="hidden sm:table-cell">טלפון</TableHead>
                <TableHead className="hidden md:table-cell">מייל</TableHead>
                <TableHead className="hidden sm:table-cell">רשומות</TableHead>
                <TableHead className="w-8"><span className="sr-only">פתיחה</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(p => {
                const own = linksByPerson.get(p.id) ?? []
                const phones = [...new Set(own.map(l => l.source_phone).filter(Boolean))]
                const counts = SOURCE_ORDER.map(s => [s, own.filter(l => l.source_type === s).length] as const).filter(([, n]) => n)
                const needsReview = own.some(l => l.method === 'auto' && !l.reviewed_at)
                return (
                  <TableRow key={p.id} className="cursor-pointer" onClick={(e) => { if (isRowOpenClick(e)) navigate('/business/people/' + p.id) }}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{initials(p.full_name)}</span>
                        <div className="flex min-w-0 flex-col">
                          <Link to={'/business/people/' + p.id} className="truncate font-medium hover:underline" onClick={(e) => e.stopPropagation()}>{p.full_name}</Link>
                          <span className="text-xs text-muted-foreground sm:hidden" dir="ltr" style={{ textAlign: 'right' }}>{phones[0] ?? ''}</span>
                        </div>
                        {needsReview && <Badge variant="outline" className="border-transparent bg-warning-subtle text-warning">לבדיקה</Badge>}
                      </div>
                    </TableCell>
                    <TableCell dir="ltr" className="hidden text-muted-foreground sm:table-cell" style={{ textAlign: 'right' }}>{phones.join(' · ') || '—'}</TableCell>
                    <TableCell className="hidden max-w-56 truncate text-muted-foreground md:table-cell">{p.email ?? '—'}</TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <div className="flex flex-wrap gap-1">
                        {counts.map(([s, n]) => (
                          <Badge key={s} variant="outline" className="border-transparent bg-muted text-muted-foreground">
                            {sourceLabel[s]}{n > 1 ? ` ×${n}` : ''}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground"><ChevronLeft className="h-4 w-4" /></TableCell>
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

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')) || '?'
}

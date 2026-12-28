import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import { useActiveflowClients, usePeopleDirectory, useWebsiteLinkSync, loadPersonRecords, sourceLabel, sourcePath } from '../../lib/usePeople'
import { useWebsitePurchases } from '../../lib/useWebsitePurchases'
import { useWebsiteTrialOutcomes } from '../../lib/useWebsiteTrialOutcomes'
import { CourseTrialStatus } from './CourseTrialStatus'
import { useProfiles } from '../../lib/useProfiles'
import { personHats, personTimeline, hatLabel, courseTypeLabel, type PersonRecords } from '../../lib/personProfile'
import { personPhoneKey } from '../../lib/personKeys'
import { formatILS } from '../../lib/format'
import { Card } from '../../components/ui/card'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Alert, AlertDescription } from '../../components/ui/alert'
import { Skeleton } from '../../components/ui/skeleton'
import { Modal } from '../../components/Modal'
import { Section, Field, inputClass } from '../../components/BusinessFormControls'
import { toast } from '../../components/ui/toast'
import { PersonJourney } from './PersonJourney'
import { ActiveflowPersonStatus } from './ActiveflowPersonStatus'
import type { Person, PersonLink } from '../../types/people.types'
import type { CustomerBilling } from '../../types/business.types'

type Tab = 'journey' | 'timeline' | 'mentoring' | 'courses' | 'payments' | 'links'

const meetingStatusLabel: Record<string, string> = { scheduled: 'מתוכננת', completed: 'התקיימה', cancelled: 'בוטלה', no_show: 'לא הגיע' }
const customerStatusLabel: Record<string, string> = { active: 'פעיל', paused: 'מוקפא', cancelled: 'הסתיים' }
const methodLabel: Record<PersonLink['method'], string> = { new: 'רשומה ראשונה', auto: 'שויך אוטומטית', manual: 'שויך ידנית' }

function fmtDate(value: string | null | undefined) {
  return value ? new Date(value).toLocaleDateString('he-IL') : '—'
}

export function PersonPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { people, links: allLinks, loading: dirLoading, error: dirError, reload } = usePeopleDirectory()
  const { orders, trials, asOf, loading: siteLoading } = useWebsitePurchases()
  const { outcomes, error: outcomeError } = useWebsiteTrialOutcomes(asOf)
  useWebsiteLinkSync(orders, trials, allLinks, reload)
  const { profiles } = useProfiles()
  const person = people.find(p => p.id === id)
  const links = useMemo(() => allLinks.filter(l => l.person_id === id), [allLinks, id])
  const crmClientIds = links.filter(link => link.source_type === 'crm_client').map(link => link.source_id)
  const crmClients = useActiveflowClients(crmClientIds)
  const [records, setRecords] = useState<PersonRecords | null>(null)
  const [billings, setBillings] = useState<CustomerBilling[]>([])
  const [error, setError] = useState('')
  const [tab, setTab] = useState<Tab>('journey')
  const [picker, setPicker] = useState<{ mode: 'merge' } | { mode: 'move'; link: PersonLink } | null>(null)
  const [editing, setEditing] = useState(false)

  const linkKey = links.map(l => l.id).sort().join()
  const load = useCallback(async () => {
    if (!links.length) return
    try {
      const r = await loadPersonRecords(links, { orders, trials })
      setRecords(r)
      const ids = r.customers.map(c => c.id)
      if (ids.length) {
        const b = await supabase.from('customer_billings').select('*').in('customer_id', ids).order('billing_month', { ascending: false })
        setBillings(b.data ?? [])
      } else setBillings([])
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkKey, orders, trials])
  useEffect(() => { void load() }, [load])

  const mentorName = useCallback((uid: string) => {
    const p = profiles.find(x => x.id === uid)
    return p ? p.email.split('@')[0] : 'מנטור'
  }, [profiles])

  const hats = records ? personHats(records) : []
  const timeline = records ? personTimeline(records, mentorName) : []
  const phones = [...new Set(links.map(l => l.source_phone).filter(Boolean))] as string[]
  const emails = [...new Set([person?.email, ...links.map(l => l.source_email)].filter(Boolean))] as string[]
  const pending = links.filter(l => l.method === 'auto' && !l.reviewed_at)

  async function rpc(action: () => PromiseLike<{ error: { message: string } | null }>, success: string) {
    const { error } = await action()
    if (error) toast.add({ title: 'הפעולה לא הושלמה', description: error.message, type: 'error' })
    else { toast.add({ title: success, type: 'success' }); await reload() }
    return !error
  }

  if (dirLoading) return <Skeleton className="h-40 w-full rounded-xl" />
  if (dirError) return <Alert variant="destructive"><AlertDescription>{dirError}</AlertDescription></Alert>
  if (!person) return <p className="text-muted-foreground">הפרופיל לא נמצא (ייתכן שאוחד עם פרופיל אחר). <Link to="/business/people" className="underline">לרשימת האנשים</Link></p>

  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: 'journey', label: 'מסע לקוח', show: true },
    { id: 'timeline', label: 'ציר זמן', show: true },
    { id: 'mentoring', label: 'ליווי', show: !!records?.students.length },
    { id: 'courses', label: 'קורסים ושיעורים', show: !!records?.enrollments.length },
    { id: 'payments', label: 'מנויים ותשלומים', show: !!(records?.customers.length || records?.orders.length) },
    { id: 'links', label: `שיוכים (${links.length})`, show: true },
  ]

  return (
    <div className="flex flex-col gap-5">
      <Link to="/business/people" className="w-fit text-sm text-muted-foreground hover:underline">← כל האנשים</Link>

      <Card className="gap-3 p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-heading text-2xl font-semibold">{person.full_name}</h2>
            <p className="text-sm text-muted-foreground" dir="ltr">{[...phones, ...emails].join(' · ') || '—'}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>עריכה</Button>
            <Button variant="outline" size="sm" onClick={() => setPicker({ mode: 'merge' })}>שיוך פרופיל נוסף</Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {hats.map(h => (
            <Badge key={h.hat} variant="outline" className={`border-transparent ${h.active ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>
              {hatLabel[h.hat]}{h.active ? '' : ' · עבר'}
            </Badge>
          ))}
          {!hats.length && !siteLoading && <span className="text-sm text-muted-foreground">אין עדיין פעילות</span>}
        </div>
        {person.notes && <p className="whitespace-pre-wrap text-sm">{person.notes}</p>}
        <ActiveflowPersonStatus records={crmClients} />
        {pending.length > 0 && (
          <Alert>
            <AlertDescription className="flex flex-wrap items-center gap-2">
              <span>{pending.length} רשומות שויכו לפרופיל הזה אוטומטית וממתינות לאישור.</span>
              <Button size="sm" variant="outline" onClick={() => setTab('links')}>לבדיקה</Button>
            </AlertDescription>
          </Alert>
        )}
      </Card>

      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      <nav className="flex gap-1 overflow-x-auto rounded-lg border border-border bg-muted p-1">
        {tabs.filter(t => t.show).map(t => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)}
            className={`whitespace-nowrap rounded-md px-4 py-1.5 text-sm font-medium transition ${tab === t.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
            {t.label}
          </button>
        ))}
      </nav>

      {tab === 'journey' && <PersonJourney personId={person.id} records={records} crmClients={crmClients} hasCrmLink={crmClientIds.length > 0} mentorName={mentorName} />}

      {tab === 'timeline' && (
        <Card className="p-5 shadow-sm">
          {!records ? <Skeleton className="h-24 w-full" /> : timeline.length === 0 ? <p className="text-muted-foreground">אין אירועים.</p> : (
            <ol className="relative space-y-4 border-s border-border ps-5">
              {timeline.map((e, i) => (
                <li key={i} className="relative">
                  <span className="absolute -start-[25px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
                  <p className="text-xs text-muted-foreground">{fmtDate(e.at)}</p>
                  <p className="font-medium">{e.path ? <Link to={e.path} className="hover:underline">{e.title}</Link> : e.title}</p>
                  {e.detail && <p className="text-sm text-muted-foreground">{e.detail}</p>}
                </li>
              ))}
            </ol>
          )}
        </Card>
      )}

      {tab === 'mentoring' && records && (
        <div className="flex flex-col gap-4">
          <Section title="מנטורים">
            <ul className="space-y-1 text-sm">
              {records.assignments.map(a => (
                <li key={a.id}>{mentorName(a.mentor_user_id)} · {fmtDate(a.valid_from)}–{a.valid_to ? fmtDate(a.valid_to) : 'היום'}{a.active && !a.valid_to ? ' (פעיל)' : ''}</li>
              ))}
              {!records.assignments.length && <li className="text-muted-foreground">לא שויך מנטור.</li>}
            </ul>
          </Section>
          <Section title={`פגישות ליווי (${records.meetings.length})`}>
            <ul className="divide-y divide-border">
              {records.meetings.map(m => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <Link to={`/mentoring/meetings/${m.id}/edit`} className="font-medium hover:underline">{fmtDate(m.starts_at)} · {m.topic || 'ללא נושא'}</Link>
                  <span className="text-muted-foreground">{mentorName(m.mentor_user_id)} · {meetingStatusLabel[m.status] ?? m.status}</span>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      )}

      {tab === 'courses' && records && (
        <Section title="קורסים פרונטליים">
          <ul className="divide-y divide-border">
            {records.enrollments.map(e => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <Link to={'/mentoring/courses/' + e.cohort.id} className="font-medium hover:underline">{courseTypeLabel[e.cohort.course_type]} · {e.cohort.name}</Link>
                <span className="text-muted-foreground">מרצה: {mentorName(e.cohort.lecturer_user_id)} · הצטרף {fmtDate(e.joined_on)}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">הקלטות וסיכומי המפגשים יופיעו כאן כשעיבוד הקלטות מפגשי הקורס יופעל.</p>
        </Section>
      )}

      {tab === 'payments' && records && (
        <div className="flex flex-col gap-4">
          {records.customers.map(c => (
            <Section key={c.id} title="מנוי אינדיקטור">
              <p className="text-sm">
                <Link to={`/business/customers/${c.id}/edit`} className="font-medium hover:underline">{c.plan} · {c.period}</Link>
                {' · '}{customerStatusLabel[c.status] ?? c.status} · {fmtDate(c.subscription_start_date)}–{fmtDate(c.subscription_end_date)}
              </p>
              {billings.filter(b => b.customer_id === c.id).length > 0 && (
                <ul className="text-sm text-muted-foreground">
                  {billings.filter(b => b.customer_id === c.id).map(b => <li key={b.id}>{b.billing_month} · {formatILS(b.amount)}</li>)}
                </ul>
              )}
            </Section>
          ))}
          {records.orders.length > 0 && (
            <Section title="רכישות באתר">
              {outcomeError && <p role="alert" className="text-destructive">{outcomeError}</p>}
              <ul className="divide-y divide-border text-sm">
                {records.orders.map(o => (
                  <li key={o.id} className="space-y-2 py-2">
                    <div className="flex flex-wrap justify-between gap-2">
                      <Link to={'/business/orders/' + o.id} className="font-medium hover:underline">{o.product_name}</Link>
                      <span className="text-muted-foreground">{formatILS(o.amount)} · {o.status} · {fmtDate(o.paid_at ?? o.created_at)}</span>
                    </div>
                    {o.course && <CourseTrialStatus trial={trials.find(t => t.order_id === o.id)} outcomes={outcomes} />}
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      )}

      {tab === 'links' && (
        <Section title="הרשומות שמרכיבות את הפרופיל">
          <ul className="divide-y divide-border">
            {links.map(l => {
              const path = sourcePath(l)
              return (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="text-sm">
                    <p className="font-medium">{path ? <Link to={path} className="hover:underline">{sourceLabel[l.source_type]}</Link> : sourceLabel[l.source_type]} · {l.source_name}</p>
                    <p className="text-muted-foreground"><span dir="ltr">{l.source_phone ?? ''}</span> · {methodLabel[l.method]}{l.method === 'auto' && !l.reviewed_at ? ' — ממתין לאישור' : ''}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {l.method === 'auto' && !l.reviewed_at && (
                      <Button size="sm" onClick={() => void rpc(() => supabase.rpc('confirm_person_link', { p_link: l.id }), 'השיוך אושר')}>✓ תקין</Button>
                    )}
                    {links.length > 1 && (
                      <Button size="sm" variant="outline" onClick={() => {
                        if (window.confirm('להפריד את הרשומה לפרופיל נפרד? המערכת לא תשייך אותה לכאן שוב אוטומטית.'))
                          void rpc(() => supabase.rpc('reject_person_link', { p_link: l.id }), 'הרשומה הופרדה')
                      }}>הפרדה</Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => setPicker({ mode: 'move', link: l })}>העברה לפרופיל אחר</Button>
                  </div>
                </li>
              )
            })}
          </ul>
        </Section>
      )}

      <PersonPicker
        open={picker !== null}
        title={picker?.mode === 'move' ? 'העברת הרשומה לפרופיל' : 'שיוך פרופיל נוסף לפרופיל הזה'}
        hint={picker?.mode === 'move' ? 'הרשומה תעבור לפרופיל שתבחרו.' : 'כל הרשומות של הפרופיל שתבחרו יעברו לכאן, והוא יימחק.'}
        people={people.filter(p => p.id !== id)}
        links={allLinks}
        onClose={() => setPicker(null)}
        onPick={async target => {
          if (!picker) return
          const ok = picker.mode === 'merge'
            ? window.confirm(`לאחד את "${target.full_name}" לתוך "${person.full_name}"?`) && await rpc(() => supabase.rpc('merge_people', { p_keep: id, p_drop: target.id }), 'הפרופילים אוחדו')
            : await rpc(() => supabase.rpc('link_person_manually', { p_type: picker.link.source_type, p_id: picker.link.source_id, p_person: target.id }), 'הרשומה הועברה')
          if (ok) {
            setPicker(null)
            if (picker.mode === 'move' && links.length === 1) navigate('/business/people/' + target.id)
          }
        }}
      />

      <EditPersonModal person={editing ? person : null} onClose={() => setEditing(false)} onSaved={reload} />
    </div>
  )
}

function PersonPicker({ open, title, hint, people, links, onClose, onPick }: {
  open: boolean; title: string; hint: string; people: Person[]; links: PersonLink[]; onClose: () => void; onPick: (p: Person) => void
}) {
  const [query, setQuery] = useState('')
  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q.length < 2) return []
    const needle = personPhoneKey(query) ?? query.replace(/\D/g, '')
    return people.filter(p => p.full_name.toLowerCase().includes(q) || (p.email ?? '').toLowerCase().includes(q) ||
      (needle.length >= 3 && links.some(l => l.person_id === p.id && (personPhoneKey(l.source_phone) ?? '').includes(needle)))).slice(0, 20)
  }, [query, people, links])
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{hint}</p>
        <input autoFocus type="search" placeholder="שם, טלפון או מייל" value={query} onChange={e => setQuery(e.target.value)} className={inputClass} />
        <ul className="max-h-80 divide-y divide-border overflow-y-auto">
          {results.map(p => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span>{p.full_name} <span className="text-muted-foreground" dir="ltr">{links.find(l => l.person_id === p.id)?.source_phone ?? ''}</span></span>
              <Button size="sm" onClick={() => onPick(p)}>בחירה</Button>
            </li>
          ))}
          {query.trim().length >= 2 && !results.length && <li className="py-2 text-sm text-muted-foreground">לא נמצאו התאמות.</li>}
        </ul>
      </div>
    </Modal>
  )
}

function EditPersonModal({ person, onClose, onSaved }: { person: Person | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(''), [email, setEmail] = useState(''), [notes, setNotes] = useState(''), [saving, setSaving] = useState(false)
  useEffect(() => {
    if (person) { setName(person.full_name); setEmail(person.email ?? ''); setNotes(person.notes ?? '') }
  }, [person])
  async function save() {
    if (!person || !name.trim()) return
    setSaving(true)
    const { error } = await supabase.from('people').update({ full_name: name.trim(), email: email.trim() || null, notes: notes.trim() || null }).eq('id', person.id)
    setSaving(false)
    if (error) { toast.add({ title: 'השמירה נכשלה', description: error.message, type: 'error' }); return }
    toast.add({ title: 'הפרופיל עודכן', type: 'success' })
    onSaved()
    onClose()
  }
  return (
    <Modal open={person !== null} onClose={onClose} title="עריכת פרופיל">
      <div className="flex flex-col gap-4">
        <Field label="שם לתצוגה" required><input value={name} onChange={e => setName(e.target.value)} className={inputClass} /></Field>
        <Field label="מייל"><input type="email" dir="ltr" value={email} onChange={e => setEmail(e.target.value)} className={inputClass} /></Field>
        <Field label="הערות" hint="הערות כלליות על האדם — לא משפיעות על הרשומות המקוריות"><textarea rows={3} value={notes} onChange={e => setNotes(e.target.value)} className={inputClass} /></Field>
        <div className="flex gap-2">
          <Button disabled={saving || !name.trim()} onClick={() => void save()}>{saving ? 'שומר…' : 'שמירה'}</Button>
          <Button variant="outline" onClick={onClose}>ביטול</Button>
        </div>
      </div>
    </Modal>
  )
}

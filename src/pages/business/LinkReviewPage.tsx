import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCheck } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { usePeopleDirectory, useWebsiteLinkSync, sourceLabel } from '../../lib/usePeople'
import { useWebsitePurchases } from '../../lib/useWebsitePurchases'
import { Card } from '../../components/ui/card'
import { Button } from '../../components/ui/button'
import { Alert, AlertDescription } from '../../components/ui/alert'
import { Skeleton } from '../../components/ui/skeleton'
import { EmptyState } from '../../components/EmptyState'
import { Section } from '../../components/BusinessFormControls'
import { toast } from '../../components/ui/toast'
import type { PersonLink } from '../../types/people.types'
import { PageHeader } from '../../components/page/PageHeader'

function Record({ link }: { link: PersonLink }) {
  return (
    <span className="text-sm">
      <span className="font-medium">{sourceLabel[link.source_type]}</span> · {link.source_name} ·{' '}
      <span dir="ltr" className="text-muted-foreground">{link.source_phone ?? '—'}</span> ·{' '}
      <span className="text-muted-foreground">{new Date(link.created_at).toLocaleDateString('he-IL')}</span>
    </span>
  )
}

/** שיוכים אוטומטיים שממתינים לאימות, והתאמות אפשריות (אותו טלפון, שם פרטי אחר) להחלטה */
export function LinkReviewPage() {
  const { people, links, suggestions, loading, error, reload } = usePeopleDirectory()
  const { orders, trials } = useWebsitePurchases()
  useWebsiteLinkSync(orders, trials, links, reload)
  const [busy, setBusy] = useState(false)

  const pending = useMemo(() => links.filter(l => l.method === 'auto' && !l.reviewed_at)
    .sort((a, b) => b.created_at.localeCompare(a.created_at)), [links])
  const personName = (id: string) => people.find(p => p.id === id)?.full_name ?? '—'
  const linkOf = (type: string, id: string) => links.find(l => l.source_type === type && l.source_id === id)

  async function call(action: () => PromiseLike<{ error: { message: string } | null }>, ok: string) {
    setBusy(true)
    const { error } = await action()
    setBusy(false)
    if (error) toast.add({ title: 'הפעולה לא הושלמה', description: error.message, type: 'error' })
    else { toast.add({ title: ok, type: 'success' }); await reload() }
  }

  async function confirmAll() {
    if (!window.confirm(`לאשר את כל ${pending.length} השיוכים האוטומטיים?`)) return
    setBusy(true)
    for (const l of pending) {
      const { error } = await supabase.rpc('confirm_person_link', { p_link: l.id })
      if (error) { toast.add({ title: 'חלק מהשיוכים לא אושרו', description: error.message, type: 'error' }); break }
    }
    setBusy(false)
    await reload()
  }

  if (loading) return <Skeleton className="h-40 w-full rounded-xl" />

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="שיוכים לבדיקה" description="שיוכים אוטומטיים והצעות איחוד — אשר/י או תקן/י כדי שכל אדם יופיע פעם אחת." />
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      {!pending.length && !suggestions.length ? (
        <EmptyState icon={CheckCheck} title="אין שיוכים שממתינים לבדיקה" description="כל שיוך אוטומטי חדש יופיע כאן ובפעמון ההתראות." />
      ) : (
        <>
          {pending.length > 0 && (
            <Section title={`שויכו אוטומטית — טלפון ושם פרטי זהים (${pending.length})`}>
              <div className="flex justify-end">
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void confirmAll()}>אישור הכל</Button>
              </div>
              <ul className="divide-y divide-border">
                {pending.map(l => {
                  const others = links.filter(o => o.person_id === l.person_id && o.id !== l.id)
                  return (
                    <li key={l.id} className="flex flex-col gap-2 py-3">
                      <Link to={'/business/people/' + l.person_id} className="font-medium hover:underline">{personName(l.person_id)}</Link>
                      <div className="flex flex-col gap-1 border-s-2 border-warning/50 ps-3">
                        <Record link={l} />
                        {others.map(o => <span key={o.id} className="text-muted-foreground">↔ <Record link={o} /></span>)}
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" disabled={busy} onClick={() => void call(() => supabase.rpc('confirm_person_link', { p_link: l.id }), 'השיוך אושר')}>✓ תקין</Button>
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => void call(() => supabase.rpc('reject_person_link', { p_link: l.id }), 'השיוך בוטל והרשומה הופרדה')}>✗ בטל שיוך</Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </Section>
          )}

          {suggestions.length > 0 && (
            <Section title={`התאמות אפשריות — אותו טלפון, שם פרטי אחר (${suggestions.length})`}>
              <p className="text-sm text-muted-foreground">למשל הורה וילד, או בני זוג. לא שויכו — רק אם זה אותו אדם.</p>
              <ul className="divide-y divide-border">
                {suggestions.map(s => {
                  const source = linkOf(s.source_type, s.source_id)
                  return (
                    <li key={s.id} className="flex flex-col gap-2 py-3">
                      <div className="flex flex-col gap-1 text-sm">
                        {source ? <Link to={'/business/people/' + source.person_id} className="hover:underline"><Record link={source} /></Link> : <span>{sourceLabel[s.source_type]}</span>}
                        <span className="text-muted-foreground">אולי זה: <Link to={'/business/people/' + s.candidate_person_id} className="font-medium text-foreground hover:underline">{personName(s.candidate_person_id)}</Link></span>
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" disabled={busy} onClick={() => void call(() => supabase.rpc('resolve_person_suggestion', { p_suggestion: s.id, p_accept: true }), 'שויך לאותו אדם')}>זה אותו אדם</Button>
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => void call(() => supabase.rpc('resolve_person_suggestion', { p_suggestion: s.id, p_accept: false }), 'סומן כאנשים שונים')}>אנשים שונים</Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </Section>
          )}
        </>
      )}
      <Card className="p-4 text-sm text-muted-foreground shadow-sm">
        כלל השיוך: רשומה חדשה משויכת אוטומטית לאדם קיים רק כשגם הטלפון וגם השם הפרטי זהים. שיוך שבוטל לא ייווצר שוב אוטומטית. שיוך ידני — מתוך דף הפרופיל.
      </Card>
    </div>
  )
}

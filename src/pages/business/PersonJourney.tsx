import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { usePersonJourneyData } from '../../lib/useJourney'
import { attendanceStats, homeworkStats, personJourney } from '../../lib/customerJourney'
import { crmStartLabel, preferredCrmStart, type CrmStartFields } from '../../lib/crmCustomerStart'
import { formatDate } from '../../lib/format'
import type { PersonRecords } from '../../lib/personProfile'
import { Section } from '../../components/BusinessFormControls'
import { KpiTile } from '../../components/page/KpiTile'
import { StatusBadge } from '../../components/page/StatusBadge'
import { RowActions } from '../../components/page/RowActions'
import { Button } from '../../components/ui/button'
import { Alert, AlertDescription } from '../../components/ui/alert'
import { Skeleton } from '../../components/ui/skeleton'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../../components/ui/alert-dialog'
import { toast } from '../../components/ui/toast'
import { TrackPanel } from './TrackPanel'
import type { CustomerTrackWithTrack, SubmissionStatus, TrialOutcome } from '../../types/journey.types'

const outcomeTone: Record<TrialOutcome, 'positive' | 'negative' | 'info'> = { purchased: 'positive', not_purchased: 'negative', in_trial: 'info' }
const outcomeShort: Record<TrialOutcome, string> = { purchased: 'רכש אינדיקטור', not_purchased: 'לא רכש אינדיקטור', in_trial: 'בתקופת ניסיון' }
const submissionLabel: Record<SubmissionStatus, string> = { submitted: 'הוגש', late: 'הוגש באיחור', missing: 'לא הוגש' }
const submissionTone: Record<SubmissionStatus, 'positive' | 'warning' | 'negative'> = { submitted: 'positive', late: 'warning', missing: 'negative' }

const day = (v: string | null | undefined) => v ? new Date(v.length === 10 ? v + 'T12:00:00' : v).toLocaleDateString('he-IL') : '—'

/** לשונית "מסע לקוח": מסלולים, נוכחות, שיעורי בית והשלבים המרכזיים */
export function PersonJourney({ personId, records, crmClients, hasCrmLink, mentorName }: {
  personId: string
  records: PersonRecords | null
  crmClients: CrmStartFields[]
  hasCrmLink: boolean
  mentorName: (id: string) => string
}) {
  const enrollmentIds = useMemo(() => records?.enrollments.map(e => e.id) ?? [], [records])
  const cohortIds = useMemo(() => [...new Set(records?.enrollments.map(e => e.cohort_id) ?? [])], [records])
  const data = usePersonJourneyData(personId, enrollmentIds, cohortIds)
  const [panel, setPanel] = useState<{ editing: CustomerTrackWithTrack | null; startedOn?: string | null } | null>(null)
  const [pendingDelete, setPendingDelete] = useState<CustomerTrackWithTrack | null>(null)

  if (!records || data.loading) return <Skeleton className="h-40 w-full rounded-xl" />

  const tracks = data.tracks
  const crmStart = preferredCrmStart(crmClients)
  const tracksById = new Map(tracks.map(t => [t.id, t]))
  const steps = personJourney(records, tracks, mentorName)
  const leadSource = [...records.leads].sort((a, b) => a.created_at.localeCompare(b.created_at))[0]?.source
  const activeMentor = records.assignments.find(a => a.active && !a.valid_to)
  const latestCohort = [...records.enrollments].sort((a, b) => b.joined_on.localeCompare(a.joined_on))[0]
  const guide = [
    activeMentor ? `מנטור: ${mentorName(activeMentor.mentor_user_id)}` : null,
    latestCohort ? `מרצה: ${mentorName(latestCohort.cohort.lecturer_user_id)}` : null,
  ].filter(Boolean).join(' · ')

  const perCohort = records.enrollments.map(en => {
    const sessions = data.sessions.filter(s => s.cohort_id === en.cohort_id)
    const assignments = data.assignments.filter(a => a.cohort_id === en.cohort_id)
    return { en, att: attendanceStats(sessions, data.attendance, en), hw: homeworkStats(assignments, data.submissions, en.id), assignments }
  })
  const att = perCohort.reduce((s, c) => ({ attended: s.attended + c.att.attended, counted: s.counted + c.att.counted, unmarked: s.unmarked + c.att.unmarked }), { attended: 0, counted: 0, unmarked: 0 })
  const hw = perCohort.reduce((s, c) => ({ submitted: s.submitted + c.hw.submitted, counted: s.counted + c.hw.counted, unmarked: s.unmarked + c.hw.unmarked }), { submitted: 0, counted: 0, unmarked: 0 })
  const completedMeetings = records.meetings.filter(m => m.status === 'completed').length
  const firstIndicator = [...records.customers].sort((a, b) => a.subscription_start_date.localeCompare(b.subscription_start_date))[0]
  const hasEnrollments = records.enrollments.length > 0

  async function remove(t: CustomerTrackWithTrack) {
    const { error } = await supabase.from('customer_tracks').delete().eq('id', t.id)
    if (error) toast.add({ title: 'מחיקת המסלול נכשלה', description: error.message, type: 'error' })
    else { toast.add({ title: 'המסלול נמחק', type: 'success' }); await data.reload() }
  }

  return (
    <div className="flex flex-col gap-4">
      {data.error && <Alert variant="destructive"><AlertDescription>{data.error}</AlertDescription></Alert>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiTile label="מקור הליד" value={<span className="text-lg">{leadSource || '—'}</span>} />
        <KpiTile label="מסלולים" value={tracks.length} hint={tracks.length ? tracks.map(t => t.track.name).join(', ') : 'לא הוזנו מסלולים'} />
        <KpiTile label="מרצה / מנטור נוכחי" value={<span className="text-lg">{guide || '—'}</span>} />
        <KpiTile label="נוכחות" value={hasEnrollments ? `${att.attended}/${att.counted}` : '—'}
          hint={hasEnrollments ? (att.unmarked ? `${att.unmarked} מפגשים לא סומנו` : 'מתוך המפגשים שכבר היו') : 'לא השתתף בקורס פרונטלי'} />
        <KpiTile label="שיעורי בית" value={hasEnrollments ? `${hw.submitted}/${hw.counted}` : '—'}
          hint={hasEnrollments ? (hw.unmarked ? `${hw.unmarked} משימות לא סומנו` : 'הוגשו מתוך המשימות שמועדן עבר') : undefined} />
        <KpiTile label="פגישות ליווי שהתקיימו" value={completedMeetings} />
      </div>

      <Section title={`מסלולים (${tracks.length})`}>
        {crmStart && <p className="text-sm text-muted-foreground">
          {crmStartLabel[crmStart.source]} · <time dateTime={crmStart.date}>{formatDate(crmStart.date)}</time>
        </p>}
        {crmClients.length > 0 && !crmStart && <p className="text-sm text-muted-foreground">תאריך הצטרפות ב־CRM טרם זוהה.</p>}
        {firstIndicator && <p className="text-sm text-muted-foreground">יש מנוי אינדיקטור מ-{day(firstIndicator.subscription_start_date)}</p>}
        {tracks.length === 0 ? (
          <p className="text-sm text-muted-foreground">עוד לא הוזנו מסלולים. הוסיפו את המסלול שהלקוח לקח אצלנו, למשל קורס או קורס + אינדיקטור.</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {tracks.map(t => {
              const from = t.upgraded_from ? tracksById.get(t.upgraded_from) : undefined
              return (
                <li key={t.id} className="flex items-start justify-between gap-3 px-3 py-2">
                  <div className="min-w-0 space-y-1">
                    <p className="font-medium">{t.track.name}</p>
                    <p className="text-xs text-muted-foreground">
                      התחיל ב-{day(t.started_on)}{from ? ` · הרחבה של ${from.track.name}` : ''}
                    </p>
                    {t.track.includes_indicator_trial && (
                      t.trial_outcome
                        ? <StatusBadge tone={outcomeTone[t.trial_outcome]}>{outcomeShort[t.trial_outcome]}{t.trial_outcome_on ? ` · ${day(t.trial_outcome_on)}` : ''}</StatusBadge>
                        : <StatusBadge tone="neutral">ניסיון באינדיקטור טרם התחיל</StatusBadge>
                    )}
                    {t.note && <p className="text-sm text-muted-foreground whitespace-pre-wrap">{t.note}</p>}
                  </div>
                  <RowActions label={t.track.name} actions={[
                    { label: 'עריכה', onSelect: () => setPanel({ editing: t }) },
                    { label: 'מחיקה', destructive: true, onSelect: () => setPendingDelete(t) },
                  ]} />
                </li>
              )
            })}
          </ul>
        )}
        <div><Button variant="outline" onClick={() => setPanel({
          editing: null, startedOn: hasCrmLink ? (tracks.length ? null : crmStart?.date ?? null) : undefined,
        })}><Plus />הוספת מסלול</Button></div>
      </Section>

      {perCohort.map(({ en, att, hw, assignments }) => {
        const marks = new Map(data.submissions.filter(s => s.enrollment_id === en.id).map(s => [s.assignment_id, s.status]))
        return (
          <Section key={en.id} title={`קורס פרונטלי: ${en.cohort.name}`}>
            <p className="text-sm text-muted-foreground">
              מרצה: {mentorName(en.cohort.lecturer_user_id)} · הצטרף ב-{day(en.joined_on)} · <Link to={'/mentoring/courses/' + en.cohort.id} className="underline">לדף המחזור</Link>
            </p>
            <p className="text-sm tabular-nums">
              נוכחות {att.attended}/{att.counted}{att.unmarked ? ` (${att.unmarked} לא סומנו)` : ''} · שיעורי בית {hw.submitted}/{hw.counted}{hw.late ? `, מתוכם ${hw.late} באיחור` : ''}
            </p>
            {assignments.length > 0 && (
              <ul className="divide-y divide-border text-sm">
                {assignments.map(a => {
                  const status = marks.get(a.id)
                  return (
                    <li key={a.id} className="flex items-center justify-between gap-2 py-1.5">
                      <span>{a.title}{a.due_on ? <span className="text-muted-foreground"> · עד {day(a.due_on)}</span> : null}</span>
                      {status ? <StatusBadge tone={submissionTone[status]}>{submissionLabel[status]}</StatusBadge> : <StatusBadge tone="neutral">טרם סומן</StatusBadge>}
                    </li>
                  )
                })}
              </ul>
            )}
          </Section>
        )
      })}

      <Section title="מסע הלקוח">
        {steps.length === 0 ? <p className="text-sm text-muted-foreground">אין עדיין שלבים.</p> : (
          <ol className="relative space-y-4 border-s border-border ps-5">
            {steps.map((s, i) => (
              <li key={i} className="relative">
                <span className="absolute -start-[25px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
                <p className="text-xs text-muted-foreground">{day(s.at)}</p>
                <p className="font-medium">{s.path ? <Link to={s.path} className="hover:underline">{s.title}</Link> : s.title}</p>
                {s.detail && <p className="text-sm text-muted-foreground">{s.detail}</p>}
              </li>
            ))}
          </ol>
        )}
      </Section>

      <TrackPanel open={panel !== null} personId={personId} editing={panel?.editing ?? null} personTracks={tracks} defaultStartedOn={panel?.startedOn}
        onClose={() => setPanel(null)} onSaved={() => { setPanel(null); void data.reload() }} />

      <AlertDialog open={pendingDelete !== null} onOpenChange={(next: boolean) => !next && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>למחוק את המסלול "{pendingDelete?.track.name}"?</AlertDialogTitle>
            <AlertDialogDescription>המסלול יימחק מכרטיס הלקוח. מסלולים שסומנו כהרחבה שלו יישארו, בלי הקישור אליו.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ביטול</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => { const t = pendingDelete; setPendingDelete(null); if (t) void remove(t) }}>מחיקת המסלול</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

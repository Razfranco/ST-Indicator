import type { CourseSession, SessionAttendance } from '../types/people.types'
import type { AssignmentSubmission, CourseAssignment, CustomerTrackWithTrack, SubmissionStatus, TrialOutcome } from '../types/journey.types'
import type { PersonRecords } from './personProfile'

/** יום בלוח השנה בישראל (yyyy-mm-dd) — תאריך בלבד נשאר כמו שהוא */
export function israelDay(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date(value))
}

const today = (now: number) => israelDay(new Date(now).toISOString())

/**
 * נוכחות של משתתף: רק מפגשים שמועדם עבר ושהתקיימו מיום ההצטרפות והלאה.
 * מפגש שעבר ולא סומן לא נחשב היעדרות — הוא נספר בנפרד.
 */
export function attendanceStats(
  sessions: CourseSession[],
  attendance: SessionAttendance[],
  enrollment: { id: string; joined_on: string },
  now = Date.now(),
): { attended: number; counted: number; unmarked: number } {
  const marks = new Map(attendance.filter(a => a.enrollment_id === enrollment.id).map(a => [a.session_id, a.present]))
  let attended = 0, counted = 0, unmarked = 0
  for (const s of sessions) {
    if (Date.parse(s.starts_at) > now || israelDay(s.starts_at) < enrollment.joined_on) continue
    const mark = marks.get(s.id)
    if (mark === undefined) unmarked++
    else { counted++; if (mark) attended++ }
  }
  return { attended, counted, unmarked }
}

/**
 * שיעורי בית של משתתף: משימות שמועד ההגשה שלהן עבר, ומשימות בלי מועד.
 * "באיחור" נספר כהוגש. "טרם סומן" לא נספר ומוחזר בנפרד.
 */
export function homeworkStats(
  assignments: CourseAssignment[],
  subs: AssignmentSubmission[],
  enrollmentId: string,
  now = Date.now(),
): { submitted: number; late: number; counted: number; unmarked: number } {
  const marks = new Map<string, SubmissionStatus>(subs.filter(s => s.enrollment_id === enrollmentId).map(s => [s.assignment_id, s.status]))
  const day = today(now)
  let submitted = 0, late = 0, counted = 0, unmarked = 0
  for (const a of assignments) {
    if (a.due_on && a.due_on >= day) continue
    const status = marks.get(a.id)
    if (!status) { unmarked++; continue }
    counted++
    if (status !== 'missing') submitted++
    if (status === 'late') late++
  }
  return { submitted, late, counted, unmarked }
}

export type JourneyKind = 'lead' | 'trial' | 'track' | 'upgrade' | 'trial_outcome' | 'cohort' | 'mentoring' | 'indicator' | 'order'
export type JourneyStep = { at: string; kind: JourneyKind; title: string; detail?: string; path?: string }

const courseLabel = { swing: 'סווינג', day_trading: 'מסחר יומי' } as const
const PAID = new Set(['paid', 'fulfilled'])

export const trialOutcomeLabel: Record<TrialOutcome, string> = {
  in_trial: 'בתקופת ניסיון באינדיקטור',
  purchased: 'רכש אינדיקטור אחרי תקופת הניסיון',
  not_purchased: 'לא רכש אינדיקטור אחרי תקופת הניסיון',
}

/** מסע הלקוח: השלבים המרכזיים מהישן לחדש (בלי כל פגישת ליווי בנפרד) */
export function personJourney(
  r: PersonRecords,
  tracks: CustomerTrackWithTrack[],
  mentorName: (id: string) => string = () => 'מנטור',
): JourneyStep[] {
  const steps: JourneyStep[] = []
  for (const l of r.leads) steps.push({ at: l.created_at, kind: 'lead', title: 'נכנס כליד', detail: l.source, path: '/business/leads?focus=' + l.id })
  for (const t of r.trials) if (t.redeemed_at) steps.push({ at: t.redeemed_at, kind: 'trial', title: 'מימש קופון ניסיון לאינדיקטור', detail: t.code })
  const byId = new Map(tracks.map(t => [t.id, t]))
  for (const t of tracks) {
    const from = t.upgraded_from ? byId.get(t.upgraded_from) : undefined
    steps.push(from
      ? { at: t.started_on, kind: 'upgrade', title: `הרחיב ממסלול ${from.track.name} למסלול ${t.track.name}`, detail: t.note ?? undefined }
      : { at: t.started_on, kind: 'track', title: `התחיל מסלול ${t.track.name}`, detail: t.note ?? undefined })
    if (t.track.includes_indicator_trial && t.trial_outcome) {
      steps.push({ at: t.trial_outcome_on ?? t.started_on, kind: 'trial_outcome', title: trialOutcomeLabel[t.trial_outcome] })
    }
  }
  for (const e of r.enrollments) {
    steps.push({ at: e.joined_on, kind: 'cohort', title: `הצטרף לקורס פרונטלי ${courseLabel[e.cohort.course_type]}`, detail: `${e.cohort.name} · מרצה: ${mentorName(e.cohort.lecturer_user_id)}`, path: '/mentoring/courses/' + e.cohort.id })
  }
  for (const a of r.assignments) steps.push({ at: a.valid_from, kind: 'mentoring', title: 'התחיל ליווי אצל ' + mentorName(a.mentor_user_id) })
  for (const c of r.customers) steps.push({ at: c.subscription_start_date, kind: 'indicator', title: 'התחיל מנוי אינדיקטור', path: `/business/customers/${c.id}/edit` })
  for (const o of r.orders) if (PAID.has(o.status)) steps.push({ at: o.paid_at ?? o.created_at, kind: 'order', title: 'רכש באתר: ' + o.product_name, path: '/business/orders/' + o.id })
  return steps
    .map((s, i) => ({ s, i }))
    .sort((a, b) => israelDay(a.s.at).localeCompare(israelDay(b.s.at)) || Date.parse(a.s.at) - Date.parse(b.s.at) || a.i - b.i)
    .map(x => x.s)
}

/** "הפך ללקוח": מסלול, מנוי, תיק ליווי, מחזור או רכישה ששולמה — מיום הליד והלאה */
export function becameCustomer(
  leadCreatedAt: string,
  r: { customers: { subscription_start_date: string }[]; students?: { created_at: string }[]; enrollments?: { joined_on: string }[]; orders?: { status: string; paid_at: string | null; created_at: string }[] },
  tracks: { started_on: string }[],
): boolean {
  const from = israelDay(leadCreatedAt)
  const dates = [
    ...tracks.map(t => t.started_on),
    ...r.customers.map(c => c.subscription_start_date),
    ...(r.students ?? []).map(s => s.created_at),
    ...(r.enrollments ?? []).map(e => e.joined_on),
    ...(r.orders ?? []).filter(o => PAID.has(o.status)).map(o => o.paid_at ?? o.created_at),
  ]
  return dates.some(d => !!d && israelDay(d) >= from)
}

/** פיצול מזהים למנות, כדי שבקשות in(...) לא יחרגו מאורך ה-URL המותר */
export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

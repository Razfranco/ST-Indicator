import type { Customer, Lead } from '../types/business.types'
import type { MentorAssignment, MentorshipMeeting, Student } from '../types/mentorship.types'
import type { CourseCohort, CourseEnrollment, CourseType } from '../types/people.types'
import type { WebsiteOrder, WebsiteTrial } from './useWebsitePurchases'
import { websiteTrialPhase } from './websiteTrialRows.ts'

/** כל מה שמקושר לאדם אחד, אחרי טעינה מהמקורות השונים */
export type PersonRecords = {
  leads: Lead[]
  customers: Customer[]
  students: Student[]
  assignments: MentorAssignment[]
  meetings: MentorshipMeeting[]
  enrollments: (CourseEnrollment & { cohort: CourseCohort })[]
  orders: WebsiteOrder[]
  trials: WebsiteTrial[]
}

export type Hat = 'lead' | 'trial' | 'indicator' | 'digital_course' | 'student' | 'frontal_swing' | 'frontal_day_trading'

export const hatLabel: Record<Hat, string> = {
  lead: 'ליד',
  trial: 'תקופת ניסיון',
  indicator: 'לקוח אינדיקטור',
  digital_course: 'קורס דיגיטלי',
  student: 'תלמיד ליווי',
  frontal_swing: 'קורס פרונטלי סווינג',
  frontal_day_trading: 'קורס פרונטלי מסחר יומי',
}

export const courseTypeLabel: Record<CourseType, string> = {
  swing: 'סווינג',
  day_trading: 'מסחר יומי',
}

export type PersonHat = { hat: Hat; active: boolean }

const PAID = new Set(['paid', 'fulfilled'])

function isFuture(value: string | null | undefined, now: number): boolean {
  return !!value && new Date(value).getTime() >= now
}

/** הכובעים של האדם — בכל סדר ובכל צירוף, עם סימון אם הכובע פעיל כעת */
export function personHats(r: PersonRecords, now = Date.now()): PersonHat[] {
  const hats = new Map<Hat, boolean>()
  const add = (hat: Hat, active: boolean) => hats.set(hat, (hats.get(hat) ?? false) || active)

  for (const l of r.leads) {
    if (l.status === 'trial_week') add('trial', isFuture(l.trial_week_expiry, now - 86_400_000))
    else add('lead', l.status === 'relevant')
  }
  for (const t of r.trials) if (t.redeemed_at && !t.archived_at) {
    add('trial', websiteTrialPhase(t, undefined, now) === 'active')
  }
  for (const c of r.customers) add('indicator', c.status === 'active')
  for (const o of r.orders) {
    if (!PAID.has(o.status)) continue
    add(o.course ? 'digital_course' : 'indicator', o.course)
  }
  for (const s of r.students) add('student', s.status === 'active')
  for (const e of r.enrollments) add(e.cohort.course_type === 'swing' ? 'frontal_swing' : 'frontal_day_trading', true)

  const order: Hat[] = ['indicator', 'digital_course', 'frontal_swing', 'frontal_day_trading', 'student', 'trial', 'lead']
  return order.filter(h => hats.has(h)).map(hat => ({ hat, active: hats.get(hat)! }))
}

export type TimelineEvent = { at: string; title: string; detail?: string; path?: string }

/** ציר זמן מאוחד מכל המקורות, מהחדש לישן */
export function personTimeline(r: PersonRecords, mentorName: (id: string) => string = () => 'מנטור'): TimelineEvent[] {
  const events: TimelineEvent[] = []
  for (const l of r.leads) {
    events.push({ at: l.created_at, title: l.status === 'trial_week' ? 'נכנס לתקופת ניסיון' : 'נכנס כליד', detail: l.source, path: '/business/' + (l.status === 'trial_week' ? 'trials' : 'leads') + '?focus=' + l.id })
  }
  for (const t of r.trials) {
    if (t.redeemed_at) events.push({ at: t.redeemed_at, title: 'מימש קופון ניסיון לאינדיקטור', detail: t.code })
  }
  for (const c of r.customers) {
    events.push({ at: c.subscription_start_date, title: 'התחיל מנוי אינדיקטור', detail: [c.plan, c.period].filter(Boolean).join(' · '), path: `/business/customers/${c.id}/edit` })
    if (c.status === 'cancelled') events.push({ at: c.subscription_end_date, title: 'מנוי האינדיקטור הסתיים' })
  }
  for (const o of r.orders) {
    if (PAID.has(o.status)) events.push({ at: o.paid_at ?? o.created_at, title: 'רכש באתר: ' + o.product_name, path: '/business/orders/' + o.id })
    else if (o.status === 'refunded') events.push({ at: o.paid_at ?? o.created_at, title: 'רכישה זוכתה: ' + o.product_name, path: '/business/orders/' + o.id })
  }
  for (const s of r.students) events.push({ at: s.created_at, title: 'נפתח תיק ליווי' })
  for (const a of r.assignments) {
    events.push({ at: a.valid_from, title: 'שויך למנטור ' + mentorName(a.mentor_user_id) })
    if (a.valid_to) events.push({ at: a.valid_to, title: 'הסתיים ליווי אצל ' + mentorName(a.mentor_user_id) })
  }
  for (const m of r.meetings) {
    if (m.status === 'completed') events.push({ at: m.starts_at, title: 'פגישת ליווי', detail: m.topic ?? undefined, path: `/mentoring/meetings/${m.id}/edit` })
  }
  for (const e of r.enrollments) {
    events.push({ at: e.joined_on, title: `הצטרף לקורס פרונטלי ${courseTypeLabel[e.cohort.course_type]}`, detail: e.cohort.name, path: '/mentoring/courses/' + e.cohort.id })
  }
  return events.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
}

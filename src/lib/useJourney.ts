import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import { becameCustomer, chunk } from './customerJourney'
import type { CourseSession, SessionAttendance } from '../types/people.types'
import type { AssignmentSubmission, BusinessTrack, CourseAssignment, CustomerTrackWithTrack } from '../types/journey.types'
import type { WebsiteOrder } from './useWebsitePurchases'

function friendly(message: string) {
  return /does not exist|schema cache/.test(message) ? 'יש להריץ את מיגרציה 0035 ב-Supabase.' : message
}

type Rows<T> = { data: T[] | null; error: { message: string } | null }

/** שאילתת in(...) במנות של 150 מזהים, ואיחוד התוצאות */
async function inChunks<T>(ids: string[], query: (part: string[]) => PromiseLike<Rows<T>>): Promise<Rows<T>> {
  const parts = await Promise.all(chunk(ids, 150).map(query))
  const error = parts.find(p => p.error)?.error ?? null
  return { data: error ? null : parts.flatMap(p => p.data ?? []), error }
}

/** קטלוג המסלולים של העסק */
export function useTrackCatalog() {
  const [tracks, setTracks] = useState<BusinessTrack[]>([])
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    const { data, error } = await supabase.from('business_tracks').select('*').order('sort_order').order('name')
    if (error) setError(friendly(error.message))
    else { setTracks(data ?? []); setError(null) }
  }, [])
  useEffect(() => { void reload() }, [reload])
  return { tracks, error, reload }
}

export type PersonJourneyData = {
  tracks: CustomerTrackWithTrack[]
  sessions: CourseSession[]
  attendance: SessionAttendance[]
  assignments: CourseAssignment[]
  submissions: AssignmentSubmission[]
}

const emptyJourney: PersonJourneyData = { tracks: [], sessions: [], attendance: [], assignments: [], submissions: [] }

/** מסלולים של האדם, ומפגשים/נוכחות/שיעורי בית של המחזורים שלו */
export function usePersonJourneyData(personId: string, enrollmentIds: string[], cohortIds: string[]) {
  const [data, setData] = useState<PersonJourneyData>(emptyJourney)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const eKey = enrollmentIds.join(), cKey = cohortIds.join()

  const reload = useCallback(async () => {
    const none = Promise.resolve({ data: [], error: null })
    const [t, s, a, h, sub] = await Promise.all([
      supabase.from('customer_tracks').select('*, track:business_tracks(id,name,includes_indicator_trial)').eq('person_id', personId).order('started_on'),
      cohortIds.length ? supabase.from('course_sessions').select('*').in('cohort_id', cohortIds).order('starts_at') : none,
      enrollmentIds.length ? supabase.from('session_attendance').select('*').in('enrollment_id', enrollmentIds) : none,
      cohortIds.length ? supabase.from('course_assignments').select('*').in('cohort_id', cohortIds).order('due_on', { nullsFirst: false }) : none,
      enrollmentIds.length ? supabase.from('assignment_submissions').select('*').in('enrollment_id', enrollmentIds) : none,
    ])
    const failed = [t, s, a, h, sub].find(r => r.error)?.error
    if (failed) setError(friendly(failed.message))
    else {
      setData({
        tracks: (t.data ?? []) as unknown as CustomerTrackWithTrack[],
        sessions: (s.data ?? []) as CourseSession[],
        attendance: (a.data ?? []) as SessionAttendance[],
        assignments: (h.data ?? []) as CourseAssignment[],
        submissions: (sub.data ?? []) as AssignmentSubmission[],
      })
      setError(null)
    }
    setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personId, eKey, cKey])

  useEffect(() => { void reload() }, [reload])
  return { ...data, loading, error, reload }
}

/** שיעורי הבית של מחזור: משימות וסימונים */
export function useCohortHomework(cohortId: string) {
  const [assignments, setAssignments] = useState<CourseAssignment[]>([])
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([])
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    const a = await supabase.from('course_assignments').select('*').eq('cohort_id', cohortId).order('due_on', { nullsFirst: false }).order('created_at')
    if (a.error) { setError(friendly(a.error.message)); return }
    const ids = (a.data ?? []).map(x => x.id)
    const s = ids.length ? await supabase.from('assignment_submissions').select('*').in('assignment_id', ids) : { data: [], error: null }
    if (s.error) { setError(friendly(s.error.message)); return }
    setAssignments(a.data ?? [])
    setSubmissions(s.data ?? [])
    setError(null)
  }, [cohortId])
  useEffect(() => { void reload() }, [reload])
  return { assignments, submissions, error, reload }
}

/**
 * לידים שהפכו ללקוח: מזהה ליד → מזהה האדם.
 * לכל ליד משויך: מסלולים, מנויים, תיקי ליווי, מחזורים ורכישות באתר — מיום הליד והלאה.
 */
export function useLeadConversions(leads: { id: string; created_at: string }[], orders: WebsiteOrder[] = []) {
  const [conversions, setConversions] = useState<Map<string, string>>(new Map())
  const key = leads.map(l => l.id).join() + '|' + orders.map(o => o.id + o.status).join()
  useEffect(() => {
    let cancelled = false
    void (async () => {
      if (!leads.length) { if (!cancelled) setConversions(new Map()); return }
      const leadLinks = await inChunks<{ source_id: string; person_id: string }>(leads.map(l => l.id), part =>
        supabase.from('person_links').select('source_id, person_id').eq('source_type', 'lead').in('source_id', part))
      if (leadLinks.error || cancelled) return
      const personByLead = new Map((leadLinks.data ?? []).map(l => [l.source_id, l.person_id]))
      const personIds = [...new Set(leads.map(l => personByLead.get(l.id)).filter(Boolean))] as string[]
      if (!personIds.length) { if (!cancelled) setConversions(new Map()); return }
      const [links, tracks] = await Promise.all([
        inChunks<{ source_type: string; source_id: string; person_id: string }>(personIds, part =>
          supabase.from('person_links').select('source_type, source_id, person_id').in('person_id', part).in('source_type', ['customer', 'student', 'website_order'])),
        inChunks<{ person_id: string; started_on: string }>(personIds, part =>
          supabase.from('customer_tracks').select('person_id, started_on').in('person_id', part)),
      ])
      if (links.error || cancelled) return
      const ofType = (t: string) => (links.data ?? []).filter(l => l.source_type === t)
      const customerIds = ofType('customer').map(l => l.source_id), studentIds = ofType('student').map(l => l.source_id)
      const [customers, students, enrollments] = await Promise.all([
        inChunks<{ id: string; subscription_start_date: string }>(customerIds, part => supabase.from('customers').select('id, subscription_start_date').in('id', part)),
        inChunks<{ id: string; created_at: string }>(studentIds, part => supabase.from('students').select('id, created_at').in('id', part)),
        inChunks<{ student_id: string; joined_on: string }>(studentIds, part => supabase.from('course_enrollments').select('student_id, joined_on').in('student_id', part)),
      ])
      if (cancelled) return
      const personOf = new Map((links.data ?? []).map(l => [l.source_type + ':' + l.source_id, l.person_id]))
      const per = new Map<string, { customers: { subscription_start_date: string }[]; students: { created_at: string }[]; enrollments: { joined_on: string }[]; orders: WebsiteOrder[]; tracks: { started_on: string }[] }>()
      const bucket = (pid: string) => { if (!per.has(pid)) per.set(pid, { customers: [], students: [], enrollments: [], orders: [], tracks: [] }); return per.get(pid)! }
      for (const o of orders) { const p = personOf.get('website_order:' + o.id); if (p) bucket(p).orders.push(o) }
      for (const c of (customers.data ?? []) as { id: string; subscription_start_date: string }[]) { const p = personOf.get('customer:' + c.id); if (p) bucket(p).customers.push(c) }
      for (const s of (students.data ?? []) as { id: string; created_at: string }[]) { const p = personOf.get('student:' + s.id); if (p) bucket(p).students.push(s) }
      for (const e of (enrollments.data ?? []) as { student_id: string; joined_on: string }[]) { const p = personOf.get('student:' + e.student_id); if (p) bucket(p).enrollments.push(e) }
      for (const t of (tracks.data ?? []) as { person_id: string; started_on: string }[]) bucket(t.person_id).tracks.push(t)
      const result = new Map<string, string>()
      for (const l of leads) {
        const pid = personByLead.get(l.id)
        const rec = pid ? per.get(pid) : undefined
        if (pid && rec && becameCustomer(l.created_at, rec, rec.tracks)) result.set(l.id, pid)
      }
      setConversions(result)
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return conversions
}

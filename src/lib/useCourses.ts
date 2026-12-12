import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import type { CourseCohort, CourseEnrollment, CourseSession, SessionAttendance } from '../types/people.types'
import type { Student } from '../types/mentorship.types'

function friendly(message: string) {
  return message.includes('does not exist') ? 'יש להריץ את מיגרציה 0031 ב-Supabase.' : message
}

/** מחזורי הקורסים הנגישים למשתמש (מנהל — הכל; מרצה — המחזורים שלו), עם מספר משתתפים */
export function useCohorts() {
  const [cohorts, setCohorts] = useState<CourseCohort[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const [c, e] = await Promise.all([
      supabase.from('course_cohorts').select('*').order('starts_on', { ascending: false }),
      supabase.from('course_enrollments').select('cohort_id'),
    ])
    const failed = c.error ?? e.error
    if (failed) setError(friendly(failed.message))
    else {
      setCohorts(c.data ?? [])
      const n: Record<string, number> = {}
      for (const row of e.data ?? []) n[row.cohort_id] = (n[row.cohort_id] ?? 0) + 1
      setCounts(n)
      setError(null)
    }
    setLoading(false)
  }, [])

  useEffect(() => { void reload() }, [reload])
  return { cohorts, counts, loading, error, reload }
}

export type CohortDetail = {
  cohort: CourseCohort
  enrollments: CourseEnrollment[]
  students: Map<string, Student>
  sessions: CourseSession[]
  attendance: SessionAttendance[]
}

/** מחזור אחד עם משתתפים, מפגשים ונוכחות */
export function useCohort(id: string) {
  const [detail, setDetail] = useState<CohortDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const [c, e, s] = await Promise.all([
      supabase.from('course_cohorts').select('*').eq('id', id).maybeSingle(),
      supabase.from('course_enrollments').select('*').eq('cohort_id', id).order('joined_on'),
      supabase.from('course_sessions').select('*').eq('cohort_id', id).order('starts_at'),
    ])
    const failed = c.error ?? e.error ?? s.error
    if (failed) { setError(friendly(failed.message)); setLoading(false); return }
    if (!c.data) { setError('המחזור לא נמצא או שאין לך גישה אליו.'); setLoading(false); return }
    const enrollments = e.data ?? [], sessions = s.data ?? []
    const [st, att] = await Promise.all([
      enrollments.length ? supabase.from('students').select('*').in('id', enrollments.map(x => x.student_id)) : Promise.resolve({ data: [], error: null }),
      sessions.length ? supabase.from('session_attendance').select('*').in('session_id', sessions.map(x => x.id)) : Promise.resolve({ data: [], error: null }),
    ])
    setDetail({
      cohort: c.data,
      enrollments,
      students: new Map((st.data ?? []).map(x => [x.id, x])),
      sessions,
      attendance: att.data ?? [],
    })
    setError(null)
    setLoading(false)
  }, [id])

  useEffect(() => { void reload() }, [reload])
  return { detail, loading, error, reload }
}

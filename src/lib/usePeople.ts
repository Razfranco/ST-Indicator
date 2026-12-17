import type { ActiveflowClient } from '../types/business.types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import { readAllPages } from './supabasePages'
import type { Person, PersonLink, PersonMatchSuggestion } from '../types/people.types'
import type { WebsiteOrder, WebsiteTrial } from './useWebsitePurchases'
import type { PersonRecords } from './personProfile'
import type { CourseCohort, CourseEnrollment } from '../types/people.types'

/** אנשים, הקישורים שלהם וההצעות הפתוחות — מסונכרן בזמן אמת לפי שינויים בקישורים */
export function usePeopleDirectory() {
  const [people, setPeople] = useState<Person[]>([])
  const [links, setLinks] = useState<PersonLink[]>([])
  const [suggestions, setSuggestions] = useState<PersonMatchSuggestion[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const activeRequest = useRef<AbortController | null>(null)

  const reload = useCallback(async () => {
    activeRequest.current?.abort()
    const controller = new AbortController()
    activeRequest.current = controller
    const signal = controller.signal
    try {
      const [p, l, s] = await Promise.all([
        readAllPages((from, to) => supabase.from('people').select('*').order('full_name').order('id').range(from, to).abortSignal(signal)),
        readAllPages((from, to) => supabase.from('person_links').select('*').order('id').range(from, to).abortSignal(signal)),
        readAllPages((from, to) => supabase.from('person_match_suggestions').select('*').is('resolved_at', null).order('id').range(from, to).abortSignal(signal)),
      ])
      if (signal.aborted) return
      setPeople(p)
      setLinks(l)
      setSuggestions(s)
      setError(null)
    } catch (err) {
      if (signal.aborted) return
      const message = (err as Error).message
      setError(message.includes('does not exist') ? 'יש להריץ את מיגרציה 0030 ב-Supabase.' : message)
    } finally {
      if (!signal.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
    let timer = 0
    const channel = supabase
      .channel(`person-links-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'person_links' }, () => {
        window.clearTimeout(timer)
        timer = window.setTimeout(() => void reload(), 1000)
      })
      .subscribe()
    return () => {
      window.clearTimeout(timer)
      activeRequest.current?.abort()
      void supabase.removeChannel(channel)
    }
  }, [reload])

  return { people, links, suggestions, loading, error, reload }
}

/** רכישות וניסיונות מהאתר אינם במסד הפלטפורמה — שולחים לשיוך את מה שעוד לא קושר */
export function useWebsiteLinkSync(orders: WebsiteOrder[], trials: WebsiteTrial[], links: PersonLink[], onLinked: () => void) {
  const sent = useRef(new Set<string>())
  useEffect(() => {
    if (!orders.length) return
    const known = new Set(links.map(l => l.source_type + ':' + l.source_id))
    const byOrder = new Map(orders.map(o => [o.id, o]))
    const records = [
      ...orders.map(o => ({ type: 'website_order', id: o.id, name: o.full_name, phone: o.phone, email: o.email })),
      ...trials.flatMap(t => {
        const o = byOrder.get(t.order_id)
        return o && t.redeemed_at ? [{ type: 'website_trial', id: t.id, name: o.full_name, phone: o.phone, email: o.email }] : []
      }),
    ].filter(r => !known.has(r.type + ':' + r.id) && !sent.current.has(r.type + ':' + r.id))
    if (!records.length) return
    records.forEach(r => sent.current.add(r.type + ':' + r.id))
    void supabase.rpc('link_website_records', { p_records: records }).then(({ error }) => {
      if (error) records.forEach(r => sent.current.delete(r.type + ':' + r.id))
      else onLinked()
    })
  }, [orders, trials, links, onLinked])
}

const idsOf = (links: PersonLink[], type: PersonLink['source_type']) => links.filter(l => l.source_type === type).map(l => l.source_id)

/** טוען את כל הרשומות המקושרות לאדם מכל המקורות */
export async function loadPersonRecords(links: PersonLink[], website: { orders: WebsiteOrder[]; trials: WebsiteTrial[] }): Promise<PersonRecords> {
  const leadIds = idsOf(links, 'lead'), customerIds = idsOf(links, 'customer'), studentIds = idsOf(links, 'student')
  const none = Promise.resolve({ data: [], error: null })
  const [leads, customers, students, assignments, meetings, enrollments] = await Promise.all([
    leadIds.length ? supabase.from('leads').select('*').in('id', leadIds) : none,
    customerIds.length ? supabase.from('customers').select('*').in('id', customerIds) : none,
    studentIds.length ? supabase.from('students').select('*').in('id', studentIds) : none,
    studentIds.length ? supabase.from('mentor_assignments').select('*').in('student_id', studentIds) : none,
    studentIds.length ? supabase.from('mentorship_meetings').select('*').in('student_id', studentIds).order('starts_at', { ascending: false }) : none,
    studentIds.length ? supabase.from('course_enrollments').select('*, cohort:course_cohorts(*)').in('student_id', studentIds) : none,
  ])
  const failed = [leads, customers, students, assignments, meetings, enrollments].find(r => r.error)?.error
  if (failed) throw new Error(failed.message)
  const orderIds = new Set(idsOf(links, 'website_order')), trialIds = new Set(idsOf(links, 'website_trial'))
  return {
    leads: leads.data ?? [],
    customers: customers.data ?? [],
    students: students.data ?? [],
    assignments: assignments.data ?? [],
    meetings: meetings.data ?? [],
    enrollments: (enrollments.data ?? []) as unknown as (CourseEnrollment & { cohort: CourseCohort })[],
    orders: website.orders.filter(o => orderIds.has(o.id)),
    trials: website.trials.filter(t => trialIds.has(t.id)),
  }
}

export const sourceLabel: Record<PersonLink['source_type'], string> = {
  lead: 'ליד',
  customer: 'לקוח אינדיקטור',
  student: 'תלמיד ליווי',
  website_order: 'רכישה באתר',
  website_trial: 'ניסיון מקופון',
  crm_lead: 'ליד CRM',
  crm_client: 'לקוח CRM',
}

export function sourcePath(link: PersonLink): string | null {
  switch (link.source_type) {
    case 'lead': return '/business/leads?focus=' + link.source_id
    case 'customer': return `/business/customers/${link.source_id}/edit`
    case 'student': return '/mentoring/students'
    case 'website_order': return '/business/orders/' + link.source_id
    default: return null
  }
}

/** נתוני CRM לפי קישורי האדם, כולל כרטיסים שאוחדו. */
export function useActiveflowClients(clientIds: string[]) {
  const idsKey = JSON.stringify(clientIds)
  const [data, setData] = useState<{ key: string; clients: ActiveflowClient[] }>()
  useEffect(() => {
    const ids: string[] = JSON.parse(idsKey)
    if (!ids.length) return
    const controller = new AbortController()
    void supabase.from('activeflow_clients').select('*').in('crm_id', ids)
      .or('paid_purchase_verified.eq.true,closed_deal_verified.eq.true')
      .order('crm_id').abortSignal(controller.signal).then(result => {
        if (!controller.signal.aborted && !result.error) setData({ key: idsKey, clients: result.data })
      })
    return () => controller.abort()
  }, [idsKey])
  return data?.key === idsKey ? data.clients : []
}

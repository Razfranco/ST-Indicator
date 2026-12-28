import type { Person, PersonLink, CourseType } from '../types/people.types'
import { preferredCrmStart, type CrmStartFields } from './crmCustomerStart.ts'
import type { WebsiteOrder } from './useWebsitePurchases'

export type CustomerProduct = { label: string; indicatorStatus?: 'active' | 'former' | 'unknown' }
type CourseEnrollment = { student_id: string; cohort_id: string }
type Cohort = { id: string; course_type: CourseType }

export type CustomerCardSources = {
  people: Person[]
  links: PersonLink[]
  subscriptions: { id: string; active: boolean }[]
  enrollments: CourseEnrollment[]
  cohorts: Cohort[]
  orders: WebsiteOrder[]
  tracks: { person_id: string; name: string }[]
  crmClients: ({ id: string; purchased_products: string[] } & Partial<CrmStartFields>)[]
}

const indicatorLabel = 'אינדיקטור'
const mentoringLabel = 'ליווי אישי'
const courseLabel: Record<CourseType, string> = {
  swing: 'קורס סווינג פרונטלי',
  day_trading: 'קורס מסחר יומי פרונטלי',
}

function productName(label: string): string {
  const clean = label.trim().replace(/\s+/g, ' ')
  switch (clean) {
    case 'מנוי אינדיקטור':
    case 'לקוח אינדיקטור':
      return indicatorLabel
    case 'קורס פרונטלי סווינג':
    case 'סווינג פרונטלי':
      return courseLabel.swing
    case 'קורס פרונטלי מסחר יומי':
    case 'מסחר יומי פרונטלי':
      return courseLabel.day_trading
    default:
      return clean
  }
}

export function customerCards(sources: CustomerCardSources) {
  const links = new Map(sources.links.map(link => [link.source_type + ':' + link.source_id, link.person_id]))
  const products = new Map<string, Map<string, CustomerProduct>>()
  const courseOrdersByPerson = new Map<string, WebsiteOrder[]>()
  const add = (personId: string | null | undefined, label: string, indicatorStatus?: CustomerProduct['indicatorStatus']) => {
    const normalized = productName(label)
    if (!personId || !normalized) return
    const byName = products.get(personId) ?? new Map<string, CustomerProduct>()
    const key = normalized.toLocaleLowerCase('he')
    const previous = byName.get(key)?.indicatorStatus
    if (previous === 'active' || (previous === 'former' && indicatorStatus === 'unknown')) return
    byName.set(key, { label: normalized, indicatorStatus: normalized === indicatorLabel ? indicatorStatus ?? 'unknown' : undefined })
    products.set(personId, byName)
  }

  for (const track of sources.tracks) add(track.person_id, track.name)
  const types = new Map(sources.cohorts.map(cohort => [cohort.id, cohort.course_type]))
  for (const enrollment of sources.enrollments) {
    const type = types.get(enrollment.cohort_id)
    if (type) add(links.get('student:' + enrollment.student_id), courseLabel[type])
  }
  for (const link of sources.links) {
    if (link.source_type === 'student') add(link.person_id, mentoringLabel)
  }
  for (const order of sources.orders) {
    if (order.status !== 'paid' && order.status !== 'fulfilled') continue
    const personId = links.get('website_order:' + order.id)
    if (order.course && personId) {
      const courses = courseOrdersByPerson.get(personId) ?? []
      courses.push(order)
      courseOrdersByPerson.set(personId, courses)
    }
    add(personId, order.course ? order.product_name : indicatorLabel)
  }
  const crmDates = new Map<string, Partial<CrmStartFields>[]>()
  for (const crm of sources.crmClients) {
    const person = links.get('crm_client:' + crm.id)
    if (!person) continue
    if (!products.has(person)) products.set(person, new Map())
    crmDates.set(person, [...(crmDates.get(person) ?? []), crm])
    for (const product of crm.purchased_products) add(person, product)
  }
  for (const sub of sources.subscriptions) {
    add(links.get('customer:' + sub.id), indicatorLabel, sub.active ? 'active' : 'former')
  }

  return sources.people.flatMap(person => {
    const items = products.get(person.id)
    if (!items) return []
    const orderedProducts = [...items.values()].sort((a, b) => {
      return Number(!!b.indicatorStatus) - Number(!!a.indicatorStatus) || a.label.localeCompare(b.label, 'he')
    })
    return [{
      person, products: orderedProducts, crmStart: preferredCrmStart(crmDates.get(person.id) ?? []),
      courseOrders: courseOrdersByPerson.get(person.id) ?? [],
    }]
  })
}

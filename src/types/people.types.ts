export type PersonSourceType = 'lead' | 'customer' | 'student' | 'website_order' | 'website_trial' | 'crm_lead' | 'crm_client'
export type PersonLinkMethod = 'new' | 'auto' | 'manual'

export type Person = {
  id: string
  created_at: string
  full_name: string
  first_name_key: string | null
  phone_key: string | null
  email: string | null
  notes: string | null
}

export type PersonLink = {
  id: string
  created_at: string
  source_type: PersonSourceType
  source_id: string
  person_id: string
  method: PersonLinkMethod
  reviewed_at: string | null
  reviewed_by: string | null
  source_name: string | null
  source_phone: string | null
  source_email: string | null
}

export type PersonMatchSuggestion = {
  id: string
  created_at: string
  source_type: PersonSourceType
  source_id: string
  candidate_person_id: string
  resolved_at: string | null
  resolved_by: string | null
}

export type CourseType = 'swing' | 'day_trading'

export type CourseCohort = {
  id: string
  created_at: string
  course_type: CourseType
  name: string
  starts_on: string
  location: string | null
  lecturer_user_id: string
  notes: string | null
}

export type CourseEnrollment = {
  id: string
  created_at: string
  cohort_id: string
  student_id: string
  joined_on: string
}

export type CourseSession = {
  id: string
  created_at: string
  cohort_id: string
  starts_at: string
  topic: string | null
  lecturer_user_id: string
  notes: string | null
}

export type SessionAttendance = {
  session_id: string
  enrollment_id: string
  present: boolean
  note: string | null
}

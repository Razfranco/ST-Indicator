export type TrialOutcome = 'in_trial' | 'purchased' | 'not_purchased'

export type BusinessTrack = {
  id: string
  created_at: string
  name: string
  includes_indicator_trial: boolean
  active: boolean
  sort_order: number
}

export type CustomerTrack = {
  id: string
  created_at: string
  person_id: string
  track_id: string
  started_on: string
  upgraded_from: string | null
  trial_outcome: TrialOutcome | null
  trial_outcome_on: string | null
  note: string | null
  created_by: string | null
}

export type CustomerTrackWithTrack = CustomerTrack & { track: Pick<BusinessTrack, 'id' | 'name' | 'includes_indicator_trial'> }

export type CourseAssignment = {
  id: string
  created_at: string
  cohort_id: string
  title: string
  due_on: string | null
  notes: string | null
  created_by: string | null
}

export type SubmissionStatus = 'submitted' | 'late' | 'missing'

export type AssignmentSubmission = {
  assignment_id: string
  enrollment_id: string
  status: SubmissionStatus
  note: string | null
  updated_by: string | null
  updated_at: string
}

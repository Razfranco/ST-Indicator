import type { Person, PersonLink, PersonMatchSuggestion, CourseCohort, CourseEnrollment, CourseSession, SessionAttendance } from './people.types'
import type { AiRun, AiSettings, StudentProfile, TranscriptVersion, SummaryReview } from '../lib/mentoringAi'
import type { BusinessRecording } from '../lib/recordings'
import type { AssignmentSubmission, BusinessTrack, CourseAssignment, CustomerTrack } from './journey.types'
import type {
  AdditionalExpense,
  AdditionalExpenseInsert,
  AdditionalExpenseUpdate,
  ActiveflowClient,
  Customer,
  CustomerBilling,
  CustomerBillingInsert,
  CustomerBillingUpdate,
  CustomerInsert,
  CustomerUpdate,
  CrmSyncRun,
  FixedExpense,
  FixedExpenseInsert,
  FixedExpenseUpdate,
  Lead,
  LeadInsert,
  WebsiteTrialOutcome,
  LeadUpdate,
  TreasuryTransaction,
  TreasuryTransactionInsert,
  TreasuryTransactionUpdate,
} from './business.types'
import type {
  MeetingTranscript,
  MeetingTranscriptInsert,
  MeetingTranscriptUpdate,
  MentorAssignment,
  MentorAssignmentInsert,
  MentorAssignmentUpdate,
  MentorshipMeeting,
  MentorshipMeetingInsert,
  MentorshipMeetingUpdate,
  Student,
  StudentInsert,
  StudentUpdate,
} from './mentorship.types'

export type Direction = 'Long' | 'Short'
export type TradeResult = 'TP1' | 'TP2' | 'SL' | 'BE'
export type UserRole = 'admin' | 'member'

export type Trade = {
  id: string
  created_at: string
  user_id: string
  entry_datetime: string
  exit_datetime: string | null
  direction: Direction
  entry_price: number | null
  exit_price: number | null
  position_size: number
  points: number | null
  pnl_dollars: number | null
  result: TradeResult
  notes: string | null
  screenshot_url: string | null
}

export type TradeInsert = Omit<Trade, 'id' | 'created_at' | 'user_id'> &
  Partial<Pick<Trade, 'id' | 'created_at' | 'user_id'>>

export type TradeUpdate = Partial<TradeInsert>

export type Profile = {
  id: string
  email: string
  role: UserRole
  approved: boolean
  business_access: boolean
  mentor_access: boolean
  created_at: string
}

export type ProfileInsert = Omit<Profile, 'created_at'> & Partial<Pick<Profile, 'created_at'>>
export type ProfileUpdate = Partial<Pick<Profile, 'role' | 'approved' | 'business_access' | 'mentor_access'>>

export type Database = {
  public: {
    Tables: {
      trades: {
        Row: Trade
        Insert: TradeInsert
        Update: TradeUpdate
        Relationships: []
      }
      profiles: {
        Row: Profile
        Insert: ProfileInsert
        Update: ProfileUpdate
        Relationships: []
      }
      customers: {
        Row: Customer
        Insert: CustomerInsert
        Update: CustomerUpdate
        Relationships: []
      }
      customer_billings: {
        Row: CustomerBilling
        Insert: CustomerBillingInsert
        Update: CustomerBillingUpdate
        Relationships: []
      }
      crm_sync_runs: {
        Row: CrmSyncRun & { scope: 'legacy_leads' | 'paid_clients' | 'verified_customers'; next_offset: number | null }
        Insert: never
        Update: never
        Relationships: []
      }
      activeflow_clients: {
        Row: ActiveflowClient
        Insert: never
        Update: never
        Relationships: []
      }
      leads: {
        Row: Lead
        Insert: LeadInsert
        Update: LeadUpdate
        Relationships: []
      }
      people: {
        Row: Person
        Insert: Omit<Person, 'id' | 'created_at'> & Partial<Pick<Person, 'id'>>
        Update: Partial<Person>
        Relationships: []
      }
      person_links: {
        Row: PersonLink
        Insert: never
        Update: never
        Relationships: []
      }
      person_match_suggestions: {
        Row: PersonMatchSuggestion
        Insert: never
        Update: never
        Relationships: []
      }
      course_cohorts: {
        Row: CourseCohort
        Insert: Omit<CourseCohort, 'id' | 'created_at'> & Partial<Pick<CourseCohort, 'id'>>
        Update: Partial<CourseCohort>
        Relationships: []
      }
      course_enrollments: {
        Row: CourseEnrollment
        Insert: Pick<CourseEnrollment, 'cohort_id' | 'student_id'> & Partial<CourseEnrollment>
        Update: Partial<CourseEnrollment>
        Relationships: []
      }
      course_sessions: {
        Row: CourseSession
        Insert: Omit<CourseSession, 'id' | 'created_at' | 'notes'> & Partial<CourseSession>
        Update: Partial<CourseSession>
        Relationships: []
      }
      business_tracks: {
        Row: BusinessTrack
        Insert: Pick<BusinessTrack, 'name'> & Partial<BusinessTrack>
        Update: Partial<BusinessTrack>
        Relationships: []
      }
      customer_tracks: {
        Row: CustomerTrack
        Insert: Pick<CustomerTrack, 'person_id' | 'track_id' | 'started_on'> & Partial<CustomerTrack>
        Update: Partial<CustomerTrack>
        Relationships: []
      }
      course_assignments: {
        Row: CourseAssignment
        Insert: Pick<CourseAssignment, 'cohort_id' | 'title'> & Partial<CourseAssignment>
        Update: Partial<CourseAssignment>
        Relationships: []
      }
      assignment_submissions: {
        Row: AssignmentSubmission
        Insert: Pick<AssignmentSubmission, 'assignment_id' | 'enrollment_id' | 'status'> & Partial<AssignmentSubmission>
        Update: Partial<AssignmentSubmission>
        Relationships: []
      }
      session_attendance: {
        Row: SessionAttendance
        Insert: Omit<SessionAttendance, 'note'> & Partial<SessionAttendance>
        Update: Partial<SessionAttendance>
        Relationships: []
      }
      website_cashflow_amounts: {
        Row: { order_id: string; gross_cents: number }
        Insert: { order_id: string; gross_cents: number }
        Update: { gross_cents: number }
        Relationships: []
      }
      website_trial_outcomes: {
        Row: WebsiteTrialOutcome
        Insert: Omit<WebsiteTrialOutcome, 'updated_at'> & Partial<Pick<WebsiteTrialOutcome, 'updated_at'>>
        Update: Partial<WebsiteTrialOutcome>
        Relationships: []
      }
      additional_expenses: {
        Row: AdditionalExpense
        Insert: AdditionalExpenseInsert
        Update: AdditionalExpenseUpdate
        Relationships: []
      }
      treasury_transactions: {
        Row: TreasuryTransaction
        Insert: TreasuryTransactionInsert
        Update: TreasuryTransactionUpdate
        Relationships: []
      }
      fixed_expenses: {
        Row: FixedExpense
        Insert: FixedExpenseInsert
        Update: FixedExpenseUpdate
        Relationships: []
      }
      students: {
        Row: Student
        Insert: StudentInsert
        Update: StudentUpdate
        Relationships: []
      }
      mentor_assignments: {
        Row: MentorAssignment
        Insert: MentorAssignmentInsert
        Update: MentorAssignmentUpdate
        Relationships: []
      }
      mentorship_meetings: {
        Row: MentorshipMeeting
        Insert: MentorshipMeetingInsert
        Update: MentorshipMeetingUpdate
        Relationships: []
      }
      mentoring_student_profiles: { Row: StudentProfile; Insert: never; Update: never; Relationships: [] }
      meeting_transcript_versions: { Row: TranscriptVersion; Insert: never; Update: never; Relationships: [] }
      meeting_summary_reviews: { Row: SummaryReview; Insert: never; Update: never; Relationships: [] }
      business_meeting_recordings: {
        Row: BusinessRecording
        Insert: never
        Update: never
        Relationships: []
      }
      meeting_ai_runs: {
        Row: AiRun
        Insert: never
        Update: never
        Relationships: []
      }
      mentoring_ai_settings: {
        Row: AiSettings
        Insert: never
        Update: Partial<AiSettings>
        Relationships: []
      }
      meeting_transcripts: {
        Row: MeetingTranscript
        Insert: MeetingTranscriptInsert
        Update: MeetingTranscriptUpdate
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: {
      customer_card_tracks: { Args: Record<PropertyKey, never>; Returns: { id: string; person_id: string; name: string }[] }
      create_business_recording: {
        Args: { p_id: string; p_title: string; p_purpose: string; p_focus: string; p_extension: string; p_bytes: number; p_consent: boolean }
        Returns: string
      }
      confirm_person_link: { Args: { p_link: string }; Returns: undefined }
      reject_person_link: { Args: { p_link: string }; Returns: string }
      link_person_manually: { Args: { p_type: string; p_id: string; p_person: string }; Returns: undefined }
      merge_people: { Args: { p_keep: string; p_drop: string }; Returns: undefined }
      resolve_person_suggestion: { Args: { p_suggestion: string; p_accept: boolean }; Returns: undefined }
      link_website_records: { Args: { p_records: { type: string; id: string; name: string; phone: string; email: string | null }[] }; Returns: number }
      transfer_student: { Args: { p_student: string; p_new_mentor: string; p_future_meetings: 'move' | 'cancel' }; Returns: number }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}

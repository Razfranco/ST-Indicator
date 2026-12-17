export type CustomerStatus = 'active' | 'paused' | 'cancelled'
export type CustomerEffectiveStatus = CustomerStatus | 'expired'

export type Customer = {
  id: string
  created_at: string
  full_name: string
  email: string | null
  tv_username: string
  discord_username: string
  status: CustomerStatus
  phone: string
  plan: string
  period: string
  subscription_start_date: string
  subscription_end_date: string
  follow_up_notes: string | null
  mentor: string
  access: string
  password: string | null
  access_removed_at: string | null
  frozen_remaining_days: number | null
  frozen_at: string | null
}

export type CustomerInsert = Omit<Customer, 'id' | 'created_at'> &
  Partial<Pick<Customer, 'id' | 'created_at'>>
export type CustomerUpdate = Partial<CustomerInsert>

export type CustomerBilling = {
  id: string
  created_at: string
  customer_id: string
  amount: number
  billing_month: string
  billing_note: string | null
  is_recurring_monthly: boolean
  plan_cost: number
  /** מע״מ שנוכה מהסכום שהוזן; amount הוא הסכום ללא מע״מ שנכנס לתזרים */
  vat_amount: number
}

export type CustomerBillingInsert = Omit<CustomerBilling, 'id' | 'created_at'> &
  Partial<Pick<CustomerBilling, 'id' | 'created_at'>>
export type CustomerBillingUpdate = Partial<CustomerBillingInsert>

export type LeadStatus = 'relevant' | 'not_relevant' | 'trial_week'
export type TrialOutcome = 'purchased' | 'not_purchased'

export type Lead = {
  crm_id?: string | null
  crm_status?: string | null
  crm_synced_at?: string | null
  email?: string | null
  id: string
  created_at: string
  full_name: string
  phone: string
  source: string
  note: string | null
  follow_up: string | null
  follow_up_at: string | null
  status: LeadStatus
  trial_week_expiry: string | null
  trial_outcome: TrialOutcome | null
  handled: boolean
}

export type CrmSyncRun = {
  id: string
  started_at: string
  finished_at: string | null
  status: 'running' | 'success' | 'partial' | 'failed'
  added: number
  updated: number
  clients_linked: number
  clients_unmatched: number
  error_count: number
  error_code: string | null
}

export type ActiveflowClient = {
  crm_id: string
  person_id: string | null
  crm_status: string | null
  crm_source: string | null
  crm_synced_at: string
  purchased_products: string[]
  paid_purchase_verified: boolean
  closed_deal_verified: boolean
  crm_joined_on: string | null
  crm_joined_on_source: 'acquisition_date' | 'status_change' | 'paid_sale_date' | null
}

/** תוצאת ניסיון למימוש קופון מהאתר (הרשומה עצמה נשמרת באתר) */
export type WebsiteTrialOutcome = {
  trial_id: string
  outcome: TrialOutcome
  updated_at: string
}

export type LeadInsert = Omit<Lead, 'id' | 'created_at'> & Partial<Pick<Lead, 'id' | 'created_at'>>
export type LeadUpdate = Partial<LeadInsert>

export type AdditionalExpense = {
  id: string
  created_at: string
  expense_name: string
  amount: number
  note: string
  expense_month: string
  /** מע״מ שזוכה; amount הוא הסכום אחרי הזיכוי שנכנס לתזרים */
  vat_amount?: number
}

export type AdditionalExpenseInsert = Omit<AdditionalExpense, 'id' | 'created_at'> &
  Partial<Pick<AdditionalExpense, 'id' | 'created_at'>>
export type AdditionalExpenseUpdate = Partial<AdditionalExpenseInsert>

export type TreasuryTransactionType = 'deposit' | 'withdrawal'

export type TreasuryTransaction = {
  id: string
  created_at: string
  transaction_date: string
  type: TreasuryTransactionType
  amount: number
  note: string | null
}

export type TreasuryTransactionInsert = Omit<TreasuryTransaction, 'id' | 'created_at'> &
  Partial<Pick<TreasuryTransaction, 'id' | 'created_at'>>
export type TreasuryTransactionUpdate = Partial<TreasuryTransactionInsert>

export type FixedExpenseRecurrence = 'weekly' | 'monthly' | 'yearly'

export type FixedExpense = {
  id: string
  created_at: string
  expense_name: string
  amount: number
  recurrence: FixedExpenseRecurrence
  start_date: string
  note: string | null
  /** מע״מ שזוכה; amount הוא הסכום אחרי הזיכוי שנכנס לתזרים */
  vat_amount?: number
}

export type FixedExpenseInsert = Omit<FixedExpense, 'id' | 'created_at'> &
  Partial<Pick<FixedExpense, 'id' | 'created_at'>>
export type FixedExpenseUpdate = Partial<FixedExpenseInsert>

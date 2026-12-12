import type { Lead, TrialOutcome } from '../types/business.types'

/** סטטוס איש ניסיון בלשונית תקופת ניסיון: פעיל, פג (טרם עודכן), או פג עם תוצאה */
export type TrialPhase = 'active' | 'expired' | TrialOutcome

export const TRIAL_PHASES: TrialPhase[] = ['active', 'expired', 'purchased', 'not_purchased']

export const trialPhaseLabel: Record<TrialPhase, string> = {
  active: 'פעיל',
  expired: 'פג — לעדכון',
  purchased: 'פג ורכש',
  not_purchased: 'פג ולא רכש',
}

export const trialPhaseClass: Record<TrialPhase, string> = {
  active: 'bg-sky-100 text-sky-800',
  expired: 'bg-orange-100 text-orange-800',
  purchased: 'bg-emerald-100 text-emerald-800',
  not_purchased: 'bg-muted text-muted-foreground',
}

/** פג = יום התוקף כבר עבר (כמו daysUntil < 0 ב-businessStats) */
export function trialExpired(lead: Pick<Lead, 'trial_week_expiry'>): boolean {
  if (!lead.trial_week_expiry) return false
  const expiry = new Date(lead.trial_week_expiry)
  const now = new Date()
  return (
    new Date(expiry.getFullYear(), expiry.getMonth(), expiry.getDate()).getTime() <
    new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  )
}

export function trialPhase(lead: Pick<Lead, 'trial_week_expiry' | 'trial_outcome'>): TrialPhase {
  if (lead.trial_outcome) return lead.trial_outcome
  return trialExpired(lead) ? 'expired' : 'active'
}

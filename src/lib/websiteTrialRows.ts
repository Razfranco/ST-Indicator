import type { Lead, TrialOutcome } from '../types/business.types'
import type { WebsiteOrder, WebsiteTrial } from './useWebsitePurchases'
import type { TrialPhase } from './trialPhase'

export function websiteTrialPhase(
  trial: Pick<WebsiteTrial, 'redeemed_at' | 'expires_at' | 'archived_at' | 'access_removed_at'>,
  outcome?: TrialOutcome,
  now = Date.now(),
): TrialPhase | 'archived' | 'access_removed' | null {
  if (!trial.redeemed_at || !trial.expires_at) return null
  const expiry = Date.parse(trial.expires_at)
  if (!Number.isFinite(expiry)) return null
  if (now >= expiry) return outcome ?? 'expired'
  if (trial.archived_at) return 'archived'
  if (trial.access_removed_at) return 'access_removed'
  return 'active'
}

export function websiteTrialNeedsAttention(trial: WebsiteTrial, now = Date.now()) {
  if (!trial.redeemed_at || trial.archived_at) return false
  return !trial.access_granted_at || !trial.notified_at ||
    (!trial.access_removed_at && !!trial.expires_at && Date.parse(trial.expires_at) <= now + 7 * 86400000)
}

/** Display canonical website records without copying them into the legacy leads table. */
export function grantedTrialRows(orders: WebsiteOrder[], trials: WebsiteTrial[], outcomes: ReadonlyMap<string, TrialOutcome> = new Map()): Lead[] {
  const byId = new Map(orders.map(order => [order.id, order]))
  return trials.flatMap(trial => {
    const order = byId.get(trial.order_id)
    if (!order || !trial.redeemed_at || !trial.access_granted_at || trial.archived_at) return []
    return [{
      id: 'website-trial:' + trial.id,
      created_at: trial.redeemed_at,
      full_name: order.full_name,
      phone: order.phone,
      source: 'מימוש קופון קורס דיגיטלי',
      status: 'trial_week' as const,
      trial_week_expiry: trial.expires_at,
      trial_outcome: outcomes.get(trial.id) ?? null,
      follow_up: null,
      follow_up_at: null,
      handled: !!trial.access_removed_at,
      note: [
        order.email,
        'TradingView: ' + (trial.tradingview_username || 'טרם נמסר'),
        'תחילת ניסיון: ' + new Date(trial.redeemed_at).toLocaleString('he-IL'),
        order.status === 'refunded' ? 'רכישה זוכתה — דורש בדיקה' : '',
        trial.access_removed_at ? 'גישה הוסרה' : 'הגישה ניתנה',
        !trial.notified_at ? 'התראת המייל ממתינה לשליחה' : '',
      ].filter(Boolean).join(' · '),
    }]
  })
}

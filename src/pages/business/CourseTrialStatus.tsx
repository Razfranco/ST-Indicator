import { StatusBadge } from '../../components/page/StatusBadge'
import { formatDateTime } from '../../lib/format'
import { trialPhaseLabel } from '../../lib/trialPhase'
import { websiteTrialPhase } from '../../lib/websiteTrialRows'
import type { WebsiteTrial } from '../../lib/useWebsitePurchases'
import type { TrialOutcome } from '../../types/business.types'

export function CourseTrialStatus({ trial, outcomes, showCode = false }: {
  trial?: WebsiteTrial
  outcomes: ReadonlyMap<string, TrialOutcome> | null
  showCode?: boolean
}) {
  if (!trial) return <p className="text-sm text-muted-foreground">אין קופון ניסיון לאינדיקטור</p>
  const phase = websiteTrialPhase(trial, outcomes?.get(trial.id))
  return (
    <div className="space-y-1.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">קופון ניסיון לאינדיקטור</span>
        {showCode && <strong dir="ltr">{trial.code}</strong>}
        <StatusBadge tone={trial.redeemed_at ? 'positive' : 'neutral'}>
          {trial.redeemed_at ? 'מומש' : 'טרם מומש'}
        </StatusBadge>
      </div>
      {!trial.redeemed_at ? <p>תקופת הניסיון טרם התחילה</p> : (
        <>
          <p className="text-xs text-muted-foreground">
            מימוש {formatDateTime(trial.redeemed_at)}
            {trial.expires_at && <> · סיום {formatDateTime(trial.expires_at)}</>}
          </p>
          {phase === 'active' ? (
            <StatusBadge tone="info">
              {trial.access_removed_at ? 'הגישה הוסרה' : 'בתקופת ניסיון'}
            </StatusBadge>
          ) : !phase ? <p>מועד סיום הניסיון אינו זמין</p> : !outcomes ? (
            <p>תקופת הניסיון הסתיימה · תוצאת הרכישה אינה זמינה כרגע</p>
          ) : (
            <StatusBadge tone={phase === 'purchased' ? 'positive' : phase === 'not_purchased' ? 'neutral' : 'warning'}>
              {trialPhaseLabel[phase]}
            </StatusBadge>
          )}
          {phase === 'active' && !trial.access_granted_at && !trial.access_removed_at && (
            <p className="text-xs text-muted-foreground">ממתין למתן גישה ב־TradingView</p>
          )}
        </>
      )}
    </div>
  )
}

import { useEffect, useState } from 'react'
import { formatTrialExpiry } from '../../lib/format'
import { Link } from 'react-router-dom'
import { LeadsPage, type ExternalTrialRow } from './LeadsPage'
import { grantedTrialRows } from '../../lib/websiteTrialRows'
import {
  useWebsitePurchases,
  websiteRequest,
} from '../../lib/useWebsitePurchases'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import { supabase } from '../../lib/supabaseClient'
import type { TrialOutcome } from '../../types/business.types'
import { PageHeader } from '../../components/page/PageHeader'
export function TrialsPage() {
  const { orders, trials, error, loading, refresh } = useWebsitePurchases()
  const [actionError, setActionError] = useState(''),
    [busy, setBusy] = useState(''),
    [outcomes, setOutcomes] = useState<Map<string, TrialOutcome>>(new Map())
  useEffect(() => {
    supabase.from('website_trial_outcomes').select('trial_id, outcome').then(({ data, error }) => {
      if (error) setActionError(error.message)
      else setOutcomes(new Map((data ?? []).map(r => [r.trial_id, r.outcome])))
    })
  }, [])
  async function setOutcome(trialId: string, outcome: TrialOutcome | null) {
    const { error } = outcome
      ? await supabase.from('website_trial_outcomes').upsert({ trial_id: trialId, outcome, updated_at: new Date().toISOString() })
      : await supabase.from('website_trial_outcomes').delete().eq('trial_id', trialId)
    if (error) throw new Error(error.message)
    setOutcomes(prev => {
      const next = new Map(prev)
      if (outcome) next.set(trialId, outcome)
      else next.delete(trialId)
      return next
    })
  }
  async function act(id: string, action: 'grant' | 'remove' | 'retry') {
    setBusy(id)
    setActionError('')
    try {
      await websiteRequest({ id, action })
      await refresh()
    } catch (e) {
      setActionError((e as Error).message)
    } finally {
      setBusy('')
    }
  }
  const confirmedRows: ExternalTrialRow[] = grantedTrialRows(orders, trials, outcomes).map(row => {
    const trial = trials.find(t => 'website-trial:' + t.id === row.id)!
    return { ...row, onOutcome: (outcome: TrialOutcome | null) => setOutcome(trial.id, outcome), onDelete: async () => { await websiteRequest({ id: trial.id, action: 'archive' }); await refresh() }, actions: <div className="flex flex-wrap gap-2">
      <Link className="underline" to={'/business/courses/' + trial.order_id}>פרטי הרכישה והקופון</Link>
      {!trial.access_removed_at && <Button variant="outline" disabled={busy === trial.id} onClick={() => void act(trial.id, 'remove')}>סימון שהוסרה גישה</Button>}
      {!trial.notified_at && <Button variant="outline" disabled={busy === trial.id} onClick={() => void act(trial.id, 'retry')}>שליחת ההתראה למייל</Button>}
    </div> }
  })
  return (
    <div className="space-y-5">
      <PageHeader title="תקופת ניסיון" description="מימושי קופון מרכישות באתר ואנשי ניסיון קיימים. יש להעניק או להסיר גישה ב־TradingView ולסמן כאן לאחר ביצוע הפעולה." />
      {(error || actionError) && (
        <p role="alert" className="text-destructive">
          {actionError || error}
        </p>
      )}
      {loading && <p>טוען מימושים…</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {trials
          .filter((t) => t.redeemed_at && !t.access_granted_at && !t.archived_at)
          .map((t) => {
            const o = orders.find((o) => o.id === t.order_id)
            const expired = Date.now() >= new Date(t.expires_at!).getTime()
            return (
              <Card key={t.id} className="space-y-3 p-5">
                <h3 className="font-semibold">
                  <Link
                    to={'/business/courses/' + t.order_id}
                    className="underline"
                  >
                    {o?.full_name}
                  </Link>
                </h3>
                <p dir="ltr">
                  {o?.email} · {o?.phone}
                </p>
                <p dir="ltr">{t.code}</p>
                <p>
                  TradingView:{' '}
                  {t.tradingview_username || 'טרם נמסר — יש לבקש מהלקוח'}
                </p>
                <p>
                  תחילת ניסיון:{' '}
                  {new Date(t.redeemed_at!).toLocaleString('he-IL')} · סיום:{' '}
                  {formatTrialExpiry(t.expires_at)}
                </p>
                <p>
                  {o?.status === 'refunded'
                    ? 'רכישה זוכתה — דורש בדיקה'
                    : expired
                      ? t.access_removed_at
                        ? 'הניסיון הסתיים · גישה הוסרה'
                        : 'הניסיון הסתיים — יש להסיר גישה'
                      : t.access_granted_at
                        ? 'בתקופת ניסיון · הגישה ניתנה'
                        : 'נדרש לצרף לאינדיקטור'}
                </p>
                {!t.notified_at && (
                  <p className="text-destructive">התראת המייל ממתינה לשליחה</p>
                )}
                <div className="flex flex-wrap gap-2">
                  {!expired &&
                    !t.access_granted_at &&
                    o?.status !== 'refunded' && (
                      <Button
                        disabled={busy === t.id}
                        onClick={() => void act(t.id, 'grant')}
                      >
                        סימון שניתנה גישה
                      </Button>
                    )}
                  {t.access_granted_at && !t.access_removed_at && (
                    <Button
                      variant="outline"
                      disabled={busy === t.id}
                      onClick={() => void act(t.id, 'remove')}
                    >
                      סימון שהוסרה גישה
                    </Button>
                  )}
                  {!t.notified_at && (
                    <Button
                      variant="outline"
                      disabled={busy === t.id}
                      onClick={() => void act(t.id, 'retry')}
                    >
                      שליחת ההתראה למייל
                    </Button>
                  )}
                </div>
              </Card>
            )
          })}
      </div>
      <LeadsPage trialsOnly externalTrials={confirmedRows} />
    </div>
  )
}

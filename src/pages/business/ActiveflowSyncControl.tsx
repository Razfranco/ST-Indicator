import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '../../components/ui/button'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabaseClient'
import type { CrmSyncRun } from '../../types/business.types'

const errors: Record<string, string> = {
  already_running: 'סנכרון CRM כבר פועל.',
  forbidden: 'נדרשת הרשאת ניהול עסקי לסנכרון.',
  not_configured: 'חיבור ה־CRM עדיין לא הוגדר.',
  crm_auth: 'ActiveFlow דחה את המפתח או את הרשאת הקריאה.',
  crm_unavailable: 'ActiveFlow לא היה זמין במהלך הסנכרון.',
  crm_rate_limit: 'ActiveFlow הגביל זמנית את מספר הקריאות.',
  crm_response_invalid: 'מבנה התשובה של ActiveFlow אינו תואם את התיעוד.',
  database_timeout: 'המסד עצר אצווה בגלל מגבלת זמן. הסנכרון ימשיך מאותו עמוד בהפעלה הבאה.',
  items_failed: 'חלק מהרשומות לא שויכו. יתר הרשומות סונכרנו.',
  time_budget: 'הסנכרון ימשיך מהעמוד הבא בהפעלה הבאה.',
  run_interrupted: 'ריצת הסנכרון הקודמת נקטעה.',
}

export function ActiveflowSyncControl({ onComplete }: { onComplete: () => void | Promise<void> }) {
  const { session, profile } = useAuth()
  const business = !!profile?.business_access
  const [runs, setRuns] = useState<CrmSyncRun[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [problem, setProblem] = useState('')
  const [checking, setChecking] = useState(false)
  const lastProcessed = useRef<string | undefined>(undefined)
  const latest = runs[0]
  const latestSuccess = runs.find(run => run.status === 'success')
  const running = latest?.status === 'running'

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const query = supabase.from('crm_sync_runs').select('id,started_at,finished_at,status,added,updated,clients_linked,clients_unmatched,error_count,error_code')
      .eq('scope', 'verified_customers').order('started_at', { ascending: false }).limit(20)
    const result = await (signal ? query.abortSignal(signal) : query)
    if (!signal?.aborted && !result.error) setRuns(result.data)
  }, [])

  useEffect(() => {
    if (!business) return
    const controller = new AbortController()
    void refresh(controller.signal)
    const timer = window.setInterval(() => void refresh(controller.signal), running || checking ? 2500 : 30000)
    return () => { controller.abort(); window.clearInterval(timer) }
  }, [business, checking, refresh, running])

  useEffect(() => {
    if (!latest?.finished_at || lastProcessed.current === latest.id) return
    const previous = lastProcessed.current
    lastProcessed.current = latest.id
    if (previous || checking) onComplete()
    if (checking) setChecking(false)
  }, [checking, latest, onComplete])

  async function synchronize() {
    if (!session || submitting) return
    setSubmitting(true)
    setProblem('')
    try {
      const response = await fetch('/api/activeflow-sync', {
        method: 'POST', headers: { Authorization: 'Bearer ' + session.access_token },
        credentials: 'omit', cache: 'no-store',
      })
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        setProblem(errors[body?.error] ?? 'לא ניתן להפעיל סנכרון כרגע.')
      } else {
        const job = await response.json()
        setRuns(previous => [{ id: job.id, started_at: new Date().toISOString(), finished_at: null,
          status: 'running', added: 0, updated: 0, clients_linked: 0, clients_unmatched: 0, error_count: 0, error_code: null }, ...previous])
        setChecking(true)
      }
      await refresh()
    } catch {
      setProblem('לא ניתן להפעיל סנכרון כרגע.')
    } finally {
      setSubmitting(false)
    }
  }

  if (!business) return null
  const syncDate = latestSuccess?.finished_at
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
    <Button type="button" variant="outline" onClick={() => void synchronize()} disabled={submitting || running || checking}>
      <RefreshCw className={running ? 'animate-spin' : undefined} />{running ? 'מסנכרן לקוחות…' : 'סנכרון לקוחות מ־CRM'}
    </Button>
    <p aria-live="polite" className="text-sm text-muted-foreground">
      {syncDate ? `סונכרן לאחרונה ב־${new Date(syncDate).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}`
        : 'עדיין אין סנכרון CRM שהושלם'}
      {latest?.status === 'success' && ` · נוספו ${latest.added}, עודכנו ${latest.updated}`}
    </p>
    {(problem || latest?.error_code) && <p role="status" className="w-full text-sm text-amber-700">
      {problem || (latest?.error_code && (errors[latest.error_code] ?? 'סנכרון ה־CRM נעצר.'))}
    </p>}
  </div>
}

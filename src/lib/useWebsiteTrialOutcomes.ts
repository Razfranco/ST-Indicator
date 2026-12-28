import { useEffect, useState } from 'react'
import type { TrialOutcome } from '../types/business.types'
import { readAllPages } from './supabasePages'
import { supabase } from './supabaseClient'

export function useWebsiteTrialOutcomes(asOf: string) {
  const [outcomes, setOutcomes] = useState<Map<string, TrialOutcome> | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!asOf) return
    const controller = new AbortController()
    const { signal } = controller
    void readAllPages((from, to) => supabase.from('website_trial_outcomes')
      .select('id:trial_id,outcome').order('trial_id').range(from, to).abortSignal(signal))
      .then(rows => {
        if (signal.aborted) return
        setOutcomes(new Map(rows.map(row => [row.id, row.outcome])))
        setError('')
      })
      .catch(() => {
        if (signal.aborted) return
        setOutcomes(null)
        setError('לא ניתן לטעון את תוצאות הניסיון.')
      })
    return () => controller.abort()
  }, [asOf])

  return { outcomes, error }
}

import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import type { Lead } from '../types/business.types'

function sortByCreated(leads: Lead[]): Lead[] {
  return [...leads].sort((a, b) => b.created_at.localeCompare(a.created_at))
}

/** טוען את הלידים ומחזיק אותם מסונכרנים בזמן אמת דרך Supabase Realtime */
export function useLeads() {
  const [leads, setLeads] = useState<Lead[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async (signal?: AbortSignal) => {
    const size = 500
    const all: Lead[] = []
    for (let offset = 0; ; offset += size) {
      const query = supabase.from('leads').select('*').order('created_at', { ascending: false })
        .order('id', { ascending: false }).range(offset, offset + size - 1)
      const result = await (signal ? query.abortSignal(signal) : query)
      if (signal?.aborted) return
      if (result.error) {
        setError(result.error.message)
        break
      }
      all.push(...result.data)
      if (result.data.length < size) {
        setError(null)
        setLeads([...new Map(all.map(lead => [lead.id, lead])).values()])
        break
      }
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    const channel = supabase
      .channel(`leads-changes-${crypto.randomUUID()}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'leads' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const inserted = payload.new as Lead
            setLeads((prev) => (prev.some((l) => l.id === inserted.id) ? prev : sortByCreated([...prev, inserted])))
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Lead
            setLeads((prev) => sortByCreated(prev.map((l) => (l.id === updated.id ? updated : l))))
          } else if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as Partial<Lead>).id
            setLeads((prev) => prev.filter((l) => l.id !== deletedId))
          }
        },
      )
      .subscribe()

    void reload(controller.signal)

    return () => {
      controller.abort()
      supabase.removeChannel(channel)
    }
  }, [reload])

  return { leads, loading, error, reload }
}

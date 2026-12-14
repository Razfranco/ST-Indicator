import { useEffect, useState } from 'react'
import { Badge } from '../../components/ui/badge'
import { supabase } from '../../lib/supabaseClient'
import type { ActiveflowClient, Lead } from '../../types/business.types'

export function ActiveflowPersonStatus({ personId, leads }: { personId: string; leads?: Lead[] }) {
  const [data, setData] = useState<{ id: string; clients: ActiveflowClient[] }>()
  useEffect(() => {
    const controller = new AbortController()
    void supabase.from('activeflow_clients').select('*').eq('person_id', personId)
      .order('crm_synced_at', { ascending: false }).abortSignal(controller.signal).then(result => {
        if (!controller.signal.aborted && !result.error) setData({ id: personId, clients: result.data })
      })
    return () => controller.abort()
  }, [personId])

  const crmLeads = leads?.filter(lead => lead.crm_id) ?? []
  const clients = data?.id === personId ? data.clients : []
  if (!crmLeads.length && !clients.length) return null
  return <section aria-label="נתוני ActiveFlow" className="space-y-2 border-t pt-3 text-sm">
    <h3 className="font-medium">ActiveFlow CRM</h3>
    {clients.map(client => <div key={client.crm_id} className="flex flex-wrap items-center gap-2">
      <Badge variant="outline">לקוח ב־CRM</Badge>
      {client.crm_status && <span>סטטוס <bdi>{client.crm_status}</bdi></span>}
      {(client.crm_source || crmLeads[0]?.source) && <span className="text-muted-foreground">
        מקור <bdi>{client.crm_source || crmLeads[0]?.source}</bdi>
      </span>}
    </div>)}
    {crmLeads.map(lead => <div key={lead.id} className="flex flex-wrap items-center gap-2">
      <Badge variant="outline">ליד ב־CRM</Badge>
      {lead.crm_status && <span>סטטוס <bdi>{lead.crm_status}</bdi></span>}
      {lead.source && <span className="text-muted-foreground">מקור <bdi>{lead.source}</bdi></span>}
    </div>)}
  </section>
}

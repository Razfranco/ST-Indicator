import { useEffect, useState } from 'react'
import { Badge } from '../../components/ui/badge'
import { supabase } from '../../lib/supabaseClient'
import type { ActiveflowClient } from '../../types/business.types'

export function ActiveflowPersonStatus({ clientIds }: { clientIds: string[] }) {
  const idsKey = JSON.stringify(clientIds)
  const [data, setData] = useState<{ key: string; clients: ActiveflowClient[] }>()
  useEffect(() => {
    const ids: string[] = JSON.parse(idsKey)
    if (!ids.length) return
    const controller = new AbortController()
    void supabase.from('activeflow_clients').select('*').in('crm_id', ids).or('paid_purchase_verified.eq.true,closed_deal_verified.eq.true')
      .order('crm_id').abortSignal(controller.signal).then(result => {
        if (!controller.signal.aborted && !result.error) setData({ key: idsKey, clients: result.data })
      })
    return () => controller.abort()
  }, [idsKey])

  // עסקה שנסגרה בלי תשלום לא מוצגת כסטטוס; המסלול נוסף ידנית בכרטיס.
  const clients = (data?.key === idsKey ? data.clients : [])
    .filter(client => client.paid_purchase_verified || client.purchased_products.length)
  if (!clients.length) return null
  return <section aria-label="נתוני ActiveFlow" className="space-y-2 border-t pt-3 text-sm">
    <h3 className="font-medium">ActiveFlow CRM</h3>
    {clients.map(client => <div key={client.crm_id} className="flex flex-wrap items-center gap-2">
      {client.paid_purchase_verified && <Badge variant="outline">רכישה ששולמה</Badge>}
      {client.purchased_products.map(product => <Badge key={product} variant="outline">{product}</Badge>)}
    </div>)}
  </section>
}

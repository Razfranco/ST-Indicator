import { Badge } from '../../components/ui/badge'
import type { ActiveflowClient } from '../../types/business.types'

export function ActiveflowPersonStatus({ records }: { records: ActiveflowClient[] }) {
  const clients = records.filter(client => client.paid_purchase_verified || client.purchased_products.length)
  if (!clients.length) return null
  return <section aria-label="נתוני ActiveFlow" className="space-y-2 border-t pt-3 text-sm">
    <h3 className="font-medium">ActiveFlow CRM</h3>
    {clients.map(client => <div key={client.crm_id} className="flex flex-wrap items-center gap-2">
      {client.paid_purchase_verified && <Badge variant="outline">רכישה ששולמה</Badge>}
      {client.purchased_products.map(product => <Badge key={product} variant="outline">{product}</Badge>)}
    </div>)}
  </section>
}

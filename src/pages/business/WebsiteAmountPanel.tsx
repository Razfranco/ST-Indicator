import { useState, type FormEvent } from 'react'
import { Field, FormActions, inputClass } from '../../components/BusinessFormControls'
import { SidePanel } from '../../components/page/SidePanel'
import { Button } from '../../components/ui/button'
import { toast } from '../../components/ui/toast'
import { formatILS } from '../../lib/format'
import { removeVat, VAT_PERCENT } from '../../lib/vat'
import type { WebsiteReceipt } from '../../lib/websiteCashflow'

export function WebsiteAmountPanel({ receipt, onSave, onClose }: {
  receipt: WebsiteReceipt
  onSave: (receipt: WebsiteReceipt, grossCents: number) => Promise<void>
  onClose: () => void
}) {
  const { order } = receipt
  const [amount, setAmount] = useState(String(receipt.grossCents / 100))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const cents = Math.round(Number(amount) * 100)
  const valid = /^\d+(\.\d{1,2})?$/.test(amount) && cents > 0 && cents <= 2_147_483_647
  const preview = valid ? removeVat(cents / 100) : null

  async function save(event: FormEvent) {
    event.preventDefault()
    if (busy || !valid) return
    setBusy(true)
    setError('')
    try {
      await onSave(receipt, cents)
      toast.add({ title: 'סכום העסקה עודכן בתזרים', type: 'success' })
      onClose()
    } catch (cause) {
      setError((cause as Error).message)
      setBusy(false)
    }
  }

  return (
    <SidePanel open onClose={() => { if (!busy) onClose() }} title="עריכת סכום העסקה בתזרים"
      description={`${order.full_name} · הזמנה #${order.order_number} · ${order.product_name}`}
      footer={<FormActions>
        <Button type="submit" form="website-amount" disabled={busy || !valid || cents === receipt.grossCents}>
          {busy ? 'שומר…' : 'שמירה'}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>ביטול</Button>
      </FormActions>}>
      <form id="website-amount" onSubmit={save} className="space-y-4">
        <p>הסכום ששולם באתר <bdi>{formatILS(order.amount, 2)}</bdi></p>
        <Field label="סכום העסקה המלא כולל מע״מ (₪)" required
          hint="הזן את הסכום הכולל, כולל מה ששולם באתר. השינוי חל בתזרים של Fin בלבד.">
          <input type="number" inputMode="decimal" min="0.01" max="21474836.47" step="0.01"
            required disabled={busy} className={inputClass} value={amount}
            onChange={e => setAmount(e.target.value)} />
        </Field>
        {preview && <p className="tabular-nums">
          מע״מ ({VAT_PERCENT}%) <bdi>{formatILS(preview.vat, 2)}</bdi>
          {' · '}לתזרים <bdi className="font-semibold">{formatILS(preview.net, 2)}</bdi>
        </p>}
        {receipt.adjusted && <Button type="button" variant="outline" disabled={busy}
          onClick={() => setAmount(String(order.amount))}>חזרה לסכום המקורי</Button>}
        {error && <p role="alert" className="text-destructive">{error}</p>}
      </form>
    </SidePanel>
  )
}

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { billingAmountAndNote, grossAmount, removeVat, VAT_PERCENT } from '../../lib/vat'
import { Field, FormActions, inputClass } from '../../components/BusinessFormControls'
import { SidePanel } from '../../components/page/SidePanel'
import { Button } from '../../components/ui/button'
import { Alert, AlertDescription } from '../../components/ui/alert'
import { toast } from '../../components/ui/toast'
import type { CustomerBilling } from '../../types/business.types'

const ils = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ₪`

/** תיבת "הסכום כולל מע״מ" עם תצוגה של הסכום שיירשם בתזרים */
export function VatToggle({ checked, amount, onChange, kind = 'income' }: {
  checked: boolean
  amount: string
  onChange: (next: boolean) => void
  /** income: מע״מ שמקוזז מהכנסה; expense: מע״מ שמזדכים עליו בהוצאה */
  kind?: 'income' | 'expense'
}) {
  const value = Number(amount)
  const preview = checked && amount !== '' && Number.isFinite(value) ? removeVat(value) : null
  return (
    <div className="flex flex-col gap-1">
      <label className="flex items-center gap-2 text-sm text-foreground">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-primary" />
        {kind === 'expense'
          ? <>הסכום כולל מע״מ — להזדכות על {VAT_PERCENT}% מע״מ</>
          : <>הסכום כולל מע״מ — להוריד {VAT_PERCENT}% מע״מ לפני הרישום בתזרים</>}
      </label>
      {preview && (
        <p className="text-sm text-muted-foreground tabular-nums">
          יירשם בתזרים: <span className="font-medium text-foreground" dir="ltr">{ils(preview.net)}</span>
          {' '}({kind === 'expense' ? 'זיכוי מע״מ' : 'מע״מ'}: <span dir="ltr">{ils(preview.vat)}</span>)
        </p>
      )}
    </div>
  )
}

/** שורת משנה מתחת לסכום הוצאה: הסכום המקורי וזיכוי המע״מ */
export function VatCreditNote({ amount, vat }: { amount: number; vat?: number }) {
  if (!(Number(vat ?? 0) > 0)) return null
  return (
    <span className="block text-xs font-normal text-muted-foreground" dir="rtl">
      כולל מע״מ {ils(grossAmount(amount, vat))} · זיכוי מע״מ {ils(Number(vat))}
    </span>
  )
}

type Draft = { amount: string; plan_cost: string; billing_month: string; billing_note: string; is_recurring_monthly: boolean; includes_vat: boolean }

const draftFrom = (b: CustomerBilling | null): Draft => ({
  // חיוב שנוכה ממנו מע״מ נפתח עם הסכום המקורי והתיבה מסומנת, כך ששמירה בלי שינוי לא משנה דבר.
  amount: b ? String(Math.round((b.amount + Number(b.vat_amount ?? 0)) * 100) / 100) : '',
  plan_cost: b ? String(b.plan_cost) : '',
  billing_month: b?.billing_month.slice(0, 7) ?? '',
  billing_note: b?.billing_note ?? '',
  is_recurring_monthly: b?.is_recurring_monthly ?? false,
  includes_vat: Number(b?.vat_amount ?? 0) > 0,
})

/** עריכת חיוב קיים. אותה רשומה מוצגת בתזרים ובהיסטוריית החיובים של הלקוח. */
export function BillingEditPanel({ billing, customerName, onClose }: {
  billing: CustomerBilling | null
  customerName?: string
  onClose: () => void
}) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(billing))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { setDraft(draftFrom(billing)); setError(null) }, [billing])

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }))
  const valid = draft.amount !== '' && draft.plan_cost !== '' && draft.billing_month !== ''

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!billing || !valid) return
    setBusy(true)
    setError(null)
    const { error } = await supabase.from('customer_billings').update({
      ...billingAmountAndNote(Number(draft.amount), draft.includes_vat, draft.billing_note),
      plan_cost: Number(draft.plan_cost),
      billing_month: `${draft.billing_month}-01`,
      is_recurring_monthly: draft.is_recurring_monthly,
    }).eq('id', billing.id)
    setBusy(false)
    if (error) {
      setError(error.message)
      return
    }
    toast.add({ title: 'החיוב עודכן', type: 'success' })
    onClose()
  }

  return (
    <SidePanel open={billing != null} onClose={onClose} title="עריכת חיוב"
      description={customerName ? `${customerName} · השינוי יופיע גם בתזרים וגם בהיסטוריית החיובים של הלקוח` : 'השינוי יופיע גם בתזרים וגם בהיסטוריית החיובים של הלקוח'}
      footer={<FormActions>
        <Button type="submit" form="billing-edit-form" disabled={busy || !valid}>{busy ? 'שומר...' : 'שמירה'}</Button>
        <Button type="button" variant="outline" onClick={onClose}>ביטול</Button>
      </FormActions>}>
      <form id="billing-edit-form" onSubmit={save} className="flex flex-col gap-4">
        {error && <Alert><AlertDescription className="text-destructive">{error}</AlertDescription></Alert>}
        <div className="grid grid-cols-2 gap-4">
          <Field label="סכום" required>
            <input type="number" inputMode="decimal" step="any" required value={draft.amount}
              onChange={(e) => set('amount', e.target.value)} className={inputClass} />
          </Field>
          <Field label="עלות מסלול" required>
            <input type="number" inputMode="decimal" step="any" required value={draft.plan_cost}
              onChange={(e) => set('plan_cost', e.target.value)} className={inputClass} />
          </Field>
          <Field label="חודש חיוב" required>
            <input type="month" required value={draft.billing_month}
              onChange={(e) => set('billing_month', e.target.value)} className={inputClass} />
          </Field>
          <Field label="חיוב חודשי חוזר">
            <label className="flex h-10 items-center gap-2 rounded-lg border border-input bg-card px-3">
              <input type="checkbox" checked={draft.is_recurring_monthly}
                onChange={(e) => set('is_recurring_monthly', e.target.checked)} className="h-4 w-4 accent-primary" />
              <span className="text-sm text-foreground">חודשי</span>
            </label>
          </Field>
        </div>
        <VatToggle checked={draft.includes_vat} amount={draft.amount} onChange={(v) => set('includes_vat', v)} />
        <Field label="הערת חיוב">
          <input type="text" value={draft.billing_note} onChange={(e) => set('billing_note', e.target.value)} className={inputClass} />
        </Field>
      </form>
    </SidePanel>
  )
}

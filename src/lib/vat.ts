/** שיעור המע״מ בישראל */
export const VAT_PERCENT = 18

/** מפרק סכום שכולל מע״מ לסכום נטו ולמע״מ, בעיגול לאגורות */
export function removeVat(gross: number, percent = VAT_PERCENT): { net: number; vat: number } {
  const grossCents = Math.round(gross * 100)
  const netCents = Math.round(grossCents * 100 / (100 + percent))
  return { net: netCents / 100, vat: (grossCents - netCents) / 100 }
}

/** סכום, מע״מ והערה לשמירת חיוב: כשהסכום כולל מע״מ, נשמר הנטו והמע״מ נשמר בנפרד */
export function billingAmountAndNote(amount: number, includesVat: boolean, note: string) {
  const { net, vat } = includesVat ? removeVat(amount) : { net: amount, vat: 0 }
  return { amount: net, vat_amount: vat, billing_note: note.trim() || null }
}

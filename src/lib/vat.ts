/** שיעור המע״מ בישראל */
export const VAT_PERCENT = 18

/** מפרק סכום שכולל מע״מ לסכום נטו ולמע״מ, בעיגול לאגורות */
export function removeVat(gross: number, percent = VAT_PERCENT): { net: number; vat: number } {
  const grossCents = Math.round(gross * 100)
  const netCents = Math.round(grossCents * 100 / (100 + percent))
  return { net: netCents / 100, vat: (grossCents - netCents) / 100 }
}

/** סכום והערה לשמירת חיוב: כשהסכום כולל מע״מ, נשמר הנטו והסכום המקורי מתועד בהערה */
export function billingAmountAndNote(amount: number, includesVat: boolean, note: string) {
  const vatNote = includesVat
    ? `הוזן ${amount.toLocaleString('en-US')} ₪ כולל מע״מ, נוכה מע״מ ${VAT_PERCENT}%`
    : null
  return {
    amount: includesVat ? removeVat(amount).net : amount,
    billing_note: [note.trim(), vatNote].filter(Boolean).join(' · ') || null,
  }
}

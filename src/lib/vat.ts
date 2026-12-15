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

/**
 * סכום הוצאה לשמירה: כשהסכום כולל מע״מ, נשמר הסכום אחרי זיכוי המע״מ והזיכוי נשמר בנפרד.
 * vat_amount נשלח רק כשיש זיכוי עכשיו או שהיה לפני כן.
 */
export function expenseAmount(amount: number, includesVat: boolean, previousVat: number | undefined): { amount: number; vat_amount?: number } {
  const { net, vat } = includesVat ? removeVat(amount) : { net: amount, vat: 0 }
  return vat > 0 || Number(previousVat ?? 0) > 0 ? { amount: net, vat_amount: vat } : { amount: net }
}

/** הסכום שהוזן במקור, לפני הורדת המע״מ */
export function grossAmount(amount: number, vat: number | undefined) {
  return Math.round((amount + Number(vat ?? 0)) * 100) / 100
}

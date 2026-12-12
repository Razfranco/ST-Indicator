/** אותו נרמול טלפון כמו person_phone_key במסד (0030): ספרות בלבד, 972 → 0, פחות מ-9 ספרות = אין */
export function personPhoneKey(value: string | null | undefined): string | null {
  const d = (value ?? '').replace(/\D/g, '')
  if (d.length < 9) return null
  return d.startsWith('972') ? '0' + d.slice(3) : d
}

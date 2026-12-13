export function formatCurrency(value: number | null): string {
  if (value == null) return '—'
  const sign = value > 0 ? '+' : ''
  return `${sign}$${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
}

/** לשימוש בפלטפורמת הניהול העסקי בלבד (שקלים) — formatCurrency נשאר לדולרים של מסחר */
export function formatILS(value: number | null, maximumFractionDigits = 0): string {
  if (value == null) return '—'
  // ערך שמתעגל לאפס מוצג "0 ₪" — בלי "-0"
  if (Math.abs(value) < 0.5 / 10 ** maximumFractionDigits) return '0 ₪'
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toLocaleString('en-US', { maximumFractionDigits })} ₪`
}

export function formatPercent(value: number | null): string {
  if (value == null) return '—'
  return `${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}%`
}

export function formatProfitFactor(value: number | null): string {
  if (value == null) return '—'
  if (!Number.isFinite(value)) return '∞'
  return value.toFixed(2)
}

/** Date-only business display. Keep date columns literal; timestamps use Israel's business day. */
export function formatTrialExpiry(value: string | null): string {
  if (!value) return '—'
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-')
    return `${day}.${month}.${year}`
  }
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', year: 'numeric',
  }).formatToParts(date)
  const part = (type: string) => parts.find(p => p.type === type)!.value
  return `${part('day')}.${part('month')}.${part('year')}`
}

/** תאריך אחיד לכל המערכת העסקית: dd.mm.yyyy (חותמות זמן לפי יום עסקים בישראל) */
export const formatDate = formatTrialExpiry

/** תאריך ושעה אחידים: dd.mm.yyyy, HH:MM לפי שעון ישראל */
export function formatDateTime(value: string | Date | null): string {
  if (!value) return '—'
  const date = value instanceof Date ? value : new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date)
  const part = (type: string) => parts.find(p => p.type === type)!.value
  return `${part('day')}.${part('month')}.${part('year')}, ${part('hour')}:${part('minute')}`
}

/** שינוי באחוזים מול תקופה קודמת; null כשאין בסיס להשוואה */
export function percentChange(current: number, previous: number | null): number | null {
  if (previous == null || previous === 0) return null
  return ((current - previous) / Math.abs(previous)) * 100
}

/** "▲ 12.3%" / "▼ 3%" — החץ מעביר כיוון גם בלי צבע */
export function formatDelta(pct: number | null): string {
  if (pct == null || !Number.isFinite(pct)) return '—'
  const rounded = Math.round(Math.abs(pct) * 10) / 10
  if (rounded === 0) return '0%'
  return `${pct > 0 ? '▲' : '▼'} ${rounded.toLocaleString('en-US', { maximumFractionDigits: 1 })}%`
}

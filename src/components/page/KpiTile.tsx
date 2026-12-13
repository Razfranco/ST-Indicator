import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Skeleton } from '../ui/skeleton'
import { Sparkline } from './Sparkline'
import { formatDelta } from '../../lib/format'

export type KpiTone = 'neutral' | 'alert' | 'positive' | 'negative'

const toneClass: Record<KpiTone, string> = {
  neutral: 'text-foreground',
  alert: 'text-negative',
  positive: 'text-positive',
  negative: 'text-negative',
}

/**
 * כרטיס KPI (DESIGN.md §6): תווית, ערך ראשי, שינוי באחוזים מול תקופה קודמת, sparkline.
 * `deltaGood`: האם עלייה היא דבר טוב (הכנסות: כן, הוצאות: לא) — קובע את צבע השינוי.
 */
export function KpiTile({ label, value, hint, icon, tone = 'neutral', loading, to, onClick, active, delta, deltaGood = 'up', deltaLabel = 'מול החודש הקודם', trend }: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  tone?: KpiTone
  loading?: boolean
  to?: string
  onClick?: () => void
  active?: boolean
  /** שינוי באחוזים (percentChange) */
  delta?: number | null
  deltaGood?: 'up' | 'down'
  deltaLabel?: string
  /** סדרת ערכים למגמה, מהישן לחדש */
  trend?: number[]
}) {
  const effectiveTone: KpiTone = tone === 'alert' && typeof value === 'number' && value <= 0 ? 'neutral' : tone
  const deltaDir: 'neutral' | 'positive' | 'negative' = delta == null || Math.abs(delta) < 0.05 ? 'neutral' : (delta > 0) === (deltaGood === 'up') ? 'positive' : 'negative'
  const deltaTone = { neutral: 'text-muted-foreground', positive: 'text-positive', negative: 'text-negative' }[deltaDir]
  const body = (
    <>
      <span className="flex items-center justify-between gap-2 text-muted-foreground">
        <span className="text-xs font-medium">{label}</span>
        {icon && <span className="text-muted-foreground [&_svg]:h-4 [&_svg]:w-4">{icon}</span>}
      </span>
      <span className="flex items-end justify-between gap-3">
        {loading ? <Skeleton className="h-8 w-24" /> : (
          <span className={`text-2xl leading-none font-semibold tabular-nums sm:text-[1.75rem] ${toneClass[effectiveTone]}`} dir="ltr">{value}</span>
        )}
        {!loading && trend && <Sparkline values={trend} label={`מגמה: ${label}`} tone={deltaDir} />}
      </span>
      {(delta !== undefined || hint) && (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
          {delta !== undefined && !loading && (
            <span className={`font-medium tabular-nums ${deltaTone}`} dir="ltr">{formatDelta(delta)}</span>
          )}
          {delta !== undefined && delta != null && !loading && <span className="text-muted-foreground">{deltaLabel}</span>}
          {hint && <span className="text-muted-foreground">{hint}</span>}
        </span>
      )}
    </>
  )
  const base = `group flex flex-col gap-2.5 rounded-lg border bg-card p-4 text-start transition-colors ${active ? 'border-primary ring-1 ring-primary' : 'border-border'}`
  const interactive = 'hover:border-input focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
  if (to) return <Link to={to} className={`${base} ${interactive}`}>{body}</Link>
  if (onClick) return <button type="button" onClick={onClick} aria-pressed={active} className={`${base} ${interactive}`}>{body}</button>
  return <div className={base}>{body}</div>
}

export function KpiGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>
}

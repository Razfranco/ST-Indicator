import type { ReactNode } from 'react'

export type StatusTone = 'positive' | 'negative' | 'warning' | 'info' | 'neutral'

const toneClass: Record<StatusTone, string> = {
  positive: 'bg-positive-subtle text-positive',
  negative: 'bg-negative-subtle text-negative',
  warning: 'bg-warning-subtle text-warning',
  info: 'bg-info-subtle text-info',
  neutral: 'bg-neutral-subtle text-muted-foreground',
}

/** תגית סטטוס סמנטית (DESIGN.md §2): טקסט בצבע על רקע עדין, עם נקודה — לא רק צבע */
export function StatusBadge({ tone, children, dot = true }: { tone: StatusTone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={`inline-flex h-5 items-center gap-1.5 rounded-sm px-1.5 text-xs font-medium whitespace-nowrap ${toneClass[tone]}`}>
      {dot && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  )
}

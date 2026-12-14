import type { ReactNode } from 'react'

type Item = { dataKey?: unknown; name?: unknown; value?: unknown; color?: string; fill?: string; payload?: unknown }

/**
 * חלונית ריחוף אחידה לגרפים (Recharts `content`): כרטיס עם כותרת, ולכל סדרה סימון צבע,
 * שם בטקסט רגיל (לא בצבע הסדרה) וערך בספרות טבלאיות.
 */
export function ChartTooltip({
  active,
  payload,
  label,
  names,
  format,
  colorOf,
  labelFormat,
}: {
  active?: boolean
  payload?: readonly Item[]
  label?: ReactNode
  names?: Record<string, string>
  format: (value: number) => string
  /** צבע לסימון כשהוא תלוי בערך (למשל רווח/הפסד) */
  colorOf?: (item: Item) => string
  labelFormat?: (label: ReactNode) => ReactNode
}) {
  if (!active || !payload?.length) return null
  return (
    <div dir="rtl" className="min-w-36 rounded-md border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      {label != null && <p className="mb-1.5 font-semibold">{labelFormat ? labelFormat(label) : label}</p>}
      <ul className="flex flex-col gap-1">
        {payload.map((item) => {
          const key = String(item.dataKey ?? item.name ?? '')
          const color = colorOf?.(item) ?? item.color ?? item.fill
          return (
            <li key={key} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span className="size-2 shrink-0 rounded-[2px]" style={{ background: color }} aria-hidden />
                {names?.[key] ?? String(item.name ?? key)}
              </span>
              <span className="font-medium tabular-nums" dir="ltr">{format(Number(item.value))}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** מקרא אחיד: סימון צבע + שם, מעל הגרף */
export function ChartLegend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[2px]" style={{ background: i.color }} aria-hidden />
          {i.label}
        </li>
      ))}
    </ul>
  )
}

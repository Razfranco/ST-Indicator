import type { ReactNode } from 'react'

/** כותרת עמוד אחידה: כותרת + מונה + תיאור קצר, ופעולות בצד השני */
export function PageHeader({ title, count, description, actions, children, level = 1 }: {
  title: string
  /** 2 כשהכותרת היא אזור בתוך עמוד שכבר יש לו כותרת ראשית */
  level?: 1 | 2
  count?: number
  description?: ReactNode
  actions?: ReactNode
  /** שורה נוספת מתחת לכותרת (למשל לשוניות סטטוס) */
  children?: ReactNode
}) {
  const Heading = level === 1 ? 'h1' : 'h2'
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <Heading className={`flex items-center gap-2 font-semibold tracking-tight ${level === 1 ? 'text-2xl' : 'text-lg'}`}>
            {title}
            {count != null && (
              <span className="rounded-sm bg-neutral-subtle px-1.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">{count.toLocaleString('he-IL')}</span>
            )}
          </Heading>
          {description && <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </header>
  )
}

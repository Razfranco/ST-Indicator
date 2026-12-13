import { cloneElement, isValidElement, useId } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { Card } from './ui/card'

export const inputClass =
  'flex h-9 w-full rounded-md border border-input bg-card px-3 py-1.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25 aria-invalid:border-negative aria-invalid:ring-3 aria-invalid:ring-negative/15 disabled:cursor-not-allowed disabled:opacity-60 pointer-coarse:h-11'

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="gap-4 p-5">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {children}
    </Card>
  )
}

/**
 * שדה טופס (DESIGN.md §6): תווית מעל, * לחובה, רמז אפור, שגיאה מתחת.
 * השגיאה מקושרת לשדה (aria-describedby + aria-invalid) כשהילד הוא אלמנט יחיד.
 */
export function Field({
  label,
  required,
  hint,
  error,
  children,
}: {
  label: string
  required?: boolean
  hint?: string
  error?: string | null
  children: ReactNode
}) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined
  const control = isValidElement(children)
    ? (() => {
        const el = children as ReactElement<Record<string, unknown>>
        const own = el.props['aria-describedby'] as string | undefined
        return cloneElement(el, {
          'aria-describedby': [own, describedBy].filter(Boolean).join(' ') || undefined,
          'aria-invalid': error ? true : el.props['aria-invalid'],
        })
      })()
    : children
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-foreground">
        {label}
        {required && <span className="text-negative" aria-hidden> *</span>}
        {required && <span className="sr-only"> (חובה)</span>}
      </span>
      {control}
      {error && <span id={errorId} className="text-xs font-medium text-negative">{error}</span>}
      {hint && <span id={hintId} className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  )
}

/** שורת כפתורי טופס אחידה: ראשי, ביטול, ומחיקה בקצה הרחוק */
export function FormActions({ children, danger }: { children: ReactNode; danger?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {children}
      {danger && <div className="ms-auto">{danger}</div>}
    </div>
  )
}

export const filterInputClass =
  'flex h-9 w-full rounded-md border border-input bg-card px-2 py-1 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20'

/** תא סינון קומפקטי לפי כותרת עמודה, לשימוש בשורת הפילטרים מעל טבלה */
export function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}

export type SortDir = 'asc' | 'desc'

/** כותרת עמודה בת-מיון: לחיצה ממיינת asc/desc עם חץ, לחיצה נוספת הופכת כיוון */
export function SortHeader<F extends string>({
  label,
  field,
  current,
  dir,
  onClick,
}: {
  label: string
  field: F
  current: F | null
  dir: SortDir
  onClick: (field: F) => void
}) {
  const active = current === field
  return (
    <th className="h-10 px-3 text-start align-middle text-xs font-medium whitespace-nowrap text-muted-foreground">
      <button
        type="button"
        onClick={() => onClick(field)}
        className={`flex items-center gap-1 whitespace-nowrap transition-colors hover:text-foreground ${active ? 'text-primary' : ''}`}
      >
        {label}
        {active && <span>{dir === 'asc' ? '↑' : '↓'}</span>}
      </button>
    </th>
  )
}

/** שדה label:value קומפקטי, לשימוש בתצוגת כרטיס (מובייל) במקום עמודת טבלה */
export function CardField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-foreground">{children}</span>
    </div>
  )
}

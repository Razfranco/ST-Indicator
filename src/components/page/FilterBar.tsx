import { useState } from 'react'
import type { ReactNode } from 'react'
import { Search, SlidersHorizontal, X } from 'lucide-react'

const control =
  'h-9 rounded-md border border-input bg-card px-3 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25 pointer-coarse:h-11'

/** שורת סינון קומפקטית: חיפוש + בחירות + "נקה" כשיש סינון פעיל */
export function FilterBar({ children, more, active, onClear, summary }: {
  children: ReactNode
  /** סינונים משניים: מוצגים תמיד במחשב, ובטלפון מאחורי כפתור "סינון" */
  more?: ReactNode
  /** מספר הסינונים הפעילים */
  active: number
  onClear: () => void
  /** טקסט קטן בצד (למשל "מוצגים 12 מתוך 40") */
  summary?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex flex-wrap items-center gap-2">
      {children}
      {more && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className={`${control} inline-flex items-center gap-1.5 sm:hidden ${open ? 'bg-muted' : ''}`}
        >
          <SlidersHorizontal className="h-4 w-4" /> סינון
        </button>
      )}
      {more && <div className={`${open ? 'flex' : 'hidden'} w-full flex-wrap items-center gap-2 sm:flex sm:w-auto`}>{more}</div>}
      {active > 0 && (
        <button type="button" onClick={onClear} className="inline-flex h-9 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:h-11">
          <X className="h-3.5 w-3.5" /> נקה סינון ({active})
        </button>
      )}
      {summary && <span className="ms-auto text-xs text-muted-foreground tabular-nums">{summary}</span>}
    </div>
  )
}

export function FilterSearch({ value, onChange, placeholder, dir, className = 'flex-1 sm:flex-none' }: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  dir?: 'ltr' | 'rtl'
  className?: string
}) {
  return (
    <label className={`relative block min-w-0 sm:w-64 ${className}`}>
      <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input
        type="search"
        aria-label={placeholder}
        value={value}
        dir={dir}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`${control} w-full ps-9 placeholder:text-muted-foreground`}
      />
    </label>
  )
}

/** בחירה קומפקטית; האפשרות הריקה מציגה את שם הסינון ("סטטוס: הכל") */
export function FilterSelect({ label, value, onChange, options }: {
  label: string
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`${control} w-[calc(50%-0.25rem)] sm:w-auto ${value ? 'border-primary bg-accent font-medium text-foreground' : ''}`}
    >
      <option value="">{label}: הכל</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )
}

/** שדה סינון חופשי קטן (למשל טלפון) */
export function FilterInput({ label, value, onChange, dir, type = 'text' }: {
  label: string
  value: string
  onChange: (v: string) => void
  dir?: 'ltr' | 'rtl'
  type?: 'text' | 'date'
}) {
  if (type === 'date') {
    return (
      <label className={`${control} inline-flex w-[calc(50%-0.25rem)] items-center gap-1.5 px-2 sm:w-auto ${value ? 'border-primary bg-accent' : ''}`}>
        <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
        <input type="date" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
      </label>
    )
  }
  return (
    <input
      type={type}
      aria-label={label}
      title={label}
      placeholder={label}
      value={value}
      dir={dir}
      onChange={(e) => onChange(e.target.value)}
      className={`${control} w-[calc(50%-0.25rem)] placeholder:text-muted-foreground sm:w-40 ${value ? 'border-primary bg-accent' : ''}`}
    />
  )
}

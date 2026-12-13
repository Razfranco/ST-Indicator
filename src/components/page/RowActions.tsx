import type { ReactNode } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../ui/dropdown-menu'
import { Button } from '../ui/button'

export type RowAction = {
  label: string
  icon?: ReactNode
  onSelect: () => void
  destructive?: boolean
  disabled?: boolean
}

/** תפריט ⋯ לפעולות שורה. פעולות מחיקה מופרדות בקו ומוצגות באדום */
export function RowActions({ label, actions }: { label: string; actions: RowAction[] }) {
  const normal = actions.filter((a) => !a.destructive)
  const destructive = actions.filter((a) => a.destructive)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label={`פעולות עבור ${label}`} onClick={(e) => e.stopPropagation()} />}
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {normal.map((a) => (
          <DropdownMenuItem key={a.label} disabled={a.disabled} onClick={a.onSelect}>{a.icon}{a.label}</DropdownMenuItem>
        ))}
        {normal.length > 0 && destructive.length > 0 && <DropdownMenuSeparator />}
        {destructive.map((a) => (
          <DropdownMenuItem key={a.label} variant="destructive" disabled={a.disabled} onClick={a.onSelect}>{a.icon}{a.label}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

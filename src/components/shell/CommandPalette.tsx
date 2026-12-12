import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CornerDownLeft, Search, User } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '../ui/dialog'
import { supabase } from '../../lib/supabaseClient'
import type { NavGroup } from '../../lib/navigation'
import { navIcons } from './navIcons'

type PersonHit = { id: string; full_name: string; phone_key: string | null; email: string | null }
type Result = { key: string; label: string; detail: string; to: string; kind: 'page' | 'person'; icon?: keyof typeof navIcons }

const digits = (s: string) => s.replace(/\D/g, '')

export function CommandPalette({ open, onOpenChange, groups, searchPeople }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  groups: NavGroup[]
  searchPeople: boolean
}) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [people, setPeople] = useState<PersonHit[] | null>(null)
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    if (!open || !searchPeople || people) return
    let cancelled = false
    void supabase
      .from('people')
      .select('id, full_name, phone_key, email')
      .order('full_name')
      .then(({ data }) => { if (!cancelled) setPeople((data as PersonHit[] | null) ?? []) })
    return () => { cancelled = true }
  }, [open, searchPeople, people])

  const results = useMemo<Result[]>(() => {
    const q = query.trim().toLowerCase()
    const pages: Result[] = groups.flatMap((g) =>
      g.items
        .filter((i) => !q || i.label.toLowerCase().includes(q) || g.label.includes(q))
        .map((i) => ({ key: i.to, label: i.label, detail: g.label, to: i.to, kind: 'page' as const, icon: i.icon })),
    )
    if (!q) return pages.slice(0, 8)
    const qDigits = digits(q)
    const persons: Result[] = (people ?? [])
      .filter((p) =>
        p.full_name.toLowerCase().includes(q) ||
        (p.email ?? '').toLowerCase().includes(q) ||
        (qDigits.length >= 3 && (p.phone_key ?? '').includes(qDigits.replace(/^972/, '0'))),
      )
      .slice(0, 8)
      .map((p) => ({ key: p.id, label: p.full_name, detail: p.phone_key ?? p.email ?? '', to: `/business/people/${p.id}`, kind: 'person' as const }))
    return [...persons, ...pages.slice(0, 5)]
  }, [query, groups, people])

  useEffect(() => setActive(0), [query])
  useEffect(() => {
    if (!open) setQuery('')
  }, [open])

  function go(r: Result | undefined) {
    if (!r) return
    onOpenChange(false)
    navigate(r.to)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, results.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); go(results[active]) }
  }

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="top-[15vh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">חיפוש</DialogTitle>
        <div className="flex items-center gap-2 border-b border-border px-4">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={searchPeople ? 'חיפוש אדם לפי שם, טלפון או אימייל, או מעבר לעמוד…' : 'מעבר לעמוד…'}
            className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            aria-label="חיפוש"
          />
          <kbd className="hidden rounded border border-border px-1.5 text-[10px] text-muted-foreground sm:inline">Esc</kbd>
        </div>
        <ul ref={listRef} className="max-h-[50vh] overflow-y-auto p-2" role="listbox">
          {results.length === 0 && (
            <li className="px-3 py-8 text-center text-sm text-muted-foreground">
              {searchPeople && people === null ? 'טוען…' : 'לא נמצאו תוצאות'}
            </li>
          )}
          {results.map((r, i) => {
            const Icon = r.kind === 'person' ? User : navIcons[r.icon!]
            return (
              <li key={r.kind + r.key} data-index={i} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(r)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-sm ${i === active ? 'bg-primary/10 text-foreground' : 'text-foreground/90'}`}
                >
                  <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="flex-1 truncate">{r.label}</span>
                  <span className="truncate text-xs text-muted-foreground" dir={r.kind === 'person' ? 'ltr' : undefined}>{r.detail}</span>
                  {i === active && <CornerDownLeft className="h-3.5 w-3.5 text-muted-foreground" />}
                </button>
              </li>
            )
          })}
        </ul>
      </DialogContent>
    </Dialog>
  )
}

import { useEffect, useMemo, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import {
  createColumnHelper,
  createPaginatedRowModel,
  createSortedRowModel,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import type { PaginationState, RowData, SortingState } from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Download } from 'lucide-react'
import { Button } from '../ui/button'
import { Checkbox } from '../ui/checkbox'
import { Skeleton } from '../ui/skeleton'
import { RowActions } from './RowActions'
import type { RowAction } from './RowActions'
import { downloadCsv, toCsv } from '../../lib/csv'
import type { CsvCell } from '../../lib/csv'
import { isRowOpenClick } from '../../lib/rowClick'
import { blankToUndefined, compareValues } from '../../lib/sort'

export type DataColumn<T> = {
  id: string
  header: string
  /** תוכן התא; ברירת מחדל: value */
  cell?: (row: T) => ReactNode
  /** הערך למיון ולייצוא. בלעדיו העמודה לא ממוינת */
  value?: (row: T) => string | number | null | undefined
  /** ערך שונה לייצוא (למשל טקסט במקום תגית) */
  exportValue?: (row: T) => CsvCell
  /** עמודת מספרים: מיושרת לקצה, tabular-nums */
  numeric?: boolean
  /** הסתרה במסכים צרים */
  hideBelow?: 'sm' | 'md' | 'lg'
  /** לא לייצא (למשל עמודת סימון) */
  noExport?: boolean
  className?: string
  /** תא כותרת שאינו טקסט (נשאר `header` לנגישות ולייצוא) */
  headerNode?: ReactNode
}

const hideClass = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell' } as const

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
})

const PAGE_SIZES = [25, 50, 100]

/** תאריך היום בישראל, yyyy-mm-dd, לשם קובץ הייצוא */
function israelDateStamp(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date())
}


/**
 * טבלת הנתונים של המערכת (DESIGN.md §6): כותרת דביקה, מיון, עימוד, בחירה, פעולות בשורה,
 * פתיחת שורה בלחיצה או ב-Enter, ייצוא CSV וכרטיסים בטלפון.
 * הסינון והחיפוש נשארים בעמוד (FilterBar) — הטבלה מקבלת את הנתונים המסוננים.
 */
export function DataTable<T extends RowData>({
  data,
  columns,
  getRowId,
  label,
  onRowOpen,
  rowActions,
  selection,
  rowTone,
  loading,
  empty,
  exportName,
  mobileCard,
  initialSort,
  pageSize = 25,
  footer,
}: {
  data: T[]
  columns: DataColumn<T>[]
  getRowId: (row: T) => string
  /** שם הטבלה לקוראי מסך, למשל "רשימת לידים" */
  label: string
  onRowOpen?: (row: T) => void
  rowActions?: (row: T) => RowAction[]
  selection?: { selected: Set<string>; onChange: (next: Set<string>) => void }
  /** הדגשת שורה שדורשת טיפול */
  rowTone?: (row: T) => 'negative' | 'warning' | null
  loading?: boolean
  empty: ReactNode
  /** שם קובץ לייצוא; בלעדיו אין כפתור ייצוא */
  exportName?: string
  /** תצוגת כרטיס בטלפון; בלעדיה הטבלה נגללת לרוחב */
  mobileCard?: (row: T) => ReactNode
  initialSort?: { id: string; desc?: boolean }
  pageSize?: number
  /** שורת סיכום (למשל סה״כ) */
  footer?: ReactNode
}) {
  const [sorting, setSorting] = useState<SortingState>(initialSort ? [{ id: initialSort.id, desc: !!initialSort.desc }] : [])
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize })

  const tableColumns = useMemo(() => {
    const helper = createColumnHelper<typeof features, T>()
    return helper.columns(
      columns.map((c) =>
        // ריק (null/undefined/'') => undefined, כדי ש-sortUndefined ישים ריקים תמיד בסוף
        helper.accessor((row: T) => blankToUndefined(c.value?.(row)), {
          id: c.id,
          header: c.header,
          enableSorting: !!c.value,
          sortUndefined: 'last',
          sortFn: (a, b, id) => compareValues(a.getValue(id), b.getValue(id)),
        }),
      ),
    )
  }, [columns])

  const table = useTable({
    features,
    columns: tableColumns,
    data,
    getRowId: (row: T) => getRowId(row),
    state: { sorting, pagination },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    // עריכה לא מקפיצה לעמוד הראשון; אחרי מחיקה בעמוד האחרון חוזרים לעמוד קיים (useEffect למטה)
    autoResetPageIndex: false,
  })

  const sizeOptions = [...new Set([pageSize, ...PAGE_SIZES])].sort((a, b) => a - b)
  const byId = useMemo(() => new Map(columns.map((c) => [c.id, c])), [columns])
  const rows = table.getRowModel().rows
  const total = data.length
  const pageCount = Math.max(1, table.getPageCount())
  // אחרי מחיקה בעמוד האחרון — חוזרים לעמוד שקיים
  const pageIndex = Math.min(pagination.pageIndex, pageCount - 1)
  useEffect(() => {
    if (pageIndex !== pagination.pageIndex) setPagination((p) => ({ ...p, pageIndex }))
  }, [pageIndex, pagination.pageIndex])
  const from = total === 0 ? 0 : pageIndex * pagination.pageSize + 1
  const to = Math.min(total, (pageIndex + 1) * pagination.pageSize)

  const pageIds = rows.map((r) => r.id)
  const allOnPageSelected = !!selection && pageIds.length > 0 && pageIds.every((id) => selection.selected.has(id))
  function togglePage(checked: boolean) {
    if (!selection) return
    const next = new Set(selection.selected)
    for (const id of pageIds) {
      if (checked) next.add(id)
      else next.delete(id)
    }
    selection.onChange(next)
  }
  function toggleRow(id: string, checked: boolean) {
    if (!selection) return
    const next = new Set(selection.selected)
    if (checked) next.add(id)
    else next.delete(id)
    selection.onChange(next)
  }

  function exportCsv() {
    const cols = columns.filter((c) => !c.noExport && (c.exportValue || c.value))
    const sorted = table.getSortedRowModel().rows.map((r) => r.original)
    const csv = toCsv(cols.map((c) => c.header), sorted.map((row) => cols.map((c) => (c.exportValue ? c.exportValue(row) : (c.value!(row) ?? null)))))
    downloadCsv(`${exportName}-${israelDateStamp()}`, csv)
  }

  function onRowKey(e: KeyboardEvent<HTMLTableRowElement>, row: T) {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onRowOpen?.(row) }
  }

  if (loading) return <TableSkeleton columns={Math.min(columns.length, 6)} />
  if (total === 0) return <>{empty}</>

  const tone = (row: T) => {
    const t = rowTone?.(row)
    return t === 'negative' ? 'bg-negative-subtle/50 shadow-[inset_-3px_0_0_var(--color-negative)]' : t === 'warning' ? 'bg-warning-subtle/50 shadow-[inset_-3px_0_0_var(--color-warning)]' : ''
  }

  return (
    <div className="flex flex-col gap-2">
      {mobileCard && (
        <ul className="flex flex-col gap-2 sm:hidden" aria-label={label}>
          {rows.map((r) => (
            <li key={r.id}>{mobileCard(r.original)}</li>
          ))}
        </ul>
      )}

      <div className={`overflow-hidden rounded-lg border border-border bg-card ${mobileCard ? 'hidden sm:block' : ''}`}>
        <div className="max-h-[calc(100dvh-14rem)] overflow-auto">
          <table className="w-full border-separate border-spacing-0 text-dense" aria-label={label}>
            <thead className="sticky top-0 z-10 bg-muted">
              <tr>
                {selection && (
                  <th scope="col" className="w-10 border-b border-border px-3 text-start">
                    <Checkbox checked={allOnPageSelected} onCheckedChange={togglePage} aria-label="בחירת כל השורות בעמוד" />
                  </th>
                )}
                {table.getHeaderGroups()[0].headers.map((header) => {
                  const col = byId.get(header.column.id)!
                  const sorted = header.column.getIsSorted()
                  const sortable = header.column.getCanSort()
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}
                      className={`h-9 border-b border-border px-3 text-xs font-medium whitespace-nowrap text-muted-foreground ${col.numeric ? 'text-end' : 'text-start'} ${col.hideBelow ? hideClass[col.hideBelow] : ''}`}
                    >
                      {sortable ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className={`inline-flex items-center gap-1 rounded-sm transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring ${sorted ? 'text-foreground' : ''} ${col.numeric ? 'flex-row-reverse' : ''}`}
                        >
                          {col.headerNode ?? col.header}
                          {sorted === 'asc' ? <ArrowUp className="h-3.5 w-3.5" /> : sorted === 'desc' ? <ArrowDown className="h-3.5 w-3.5" /> : <ChevronsUpDown className="h-3.5 w-3.5 opacity-40" />}
                        </button>
                      ) : (col.headerNode ?? col.header)}
                    </th>
                  )
                })}
                {rowActions && <th scope="col" className="w-12 border-b border-border px-3"><span className="sr-only">פעולות</span></th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const row = r.original
                const selected = selection?.selected.has(r.id)
                return (
                  <tr
                    key={r.id}
                    tabIndex={onRowOpen ? 0 : undefined}
                    onClick={onRowOpen ? (e) => { if (isRowOpenClick(e)) onRowOpen(row) } : undefined}
                    onKeyDown={onRowOpen ? (e) => onRowKey(e, row) : undefined}
                    data-selected={selected ? '' : undefined}
                    className={`group transition-colors ${onRowOpen ? 'cursor-pointer hover:bg-muted/60 focus-visible:bg-accent focus-visible:outline-none' : ''} ${selected ? 'bg-accent' : ''} ${tone(row)}`}
                  >
                    {selection && (
                      <td className="border-b border-border px-3 py-2 group-last:border-b-0" onClick={(e) => e.stopPropagation()}>
                        <Checkbox checked={!!selected} onCheckedChange={(c: boolean) => toggleRow(r.id, c)} aria-label="בחירת שורה" />
                      </td>
                    )}
                    {columns.map((col) => (
                      <td
                        key={col.id}
                        className={`border-b border-border px-3 py-2 align-middle whitespace-nowrap group-last:border-b-0 ${col.numeric ? 'text-end tabular-nums' : 'text-start'} ${col.hideBelow ? hideClass[col.hideBelow] : ''} ${col.className ?? ''}`}
                      >
                        {col.cell ? col.cell(row) : (col.value?.(row) ?? '—')}
                      </td>
                    ))}
                    {rowActions && (
                      <td className="border-b border-border px-2 py-1 text-end group-last:border-b-0" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                        <RowActions label="השורה" actions={rowActions(row)} />
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
            {footer && <tfoot className="sticky bottom-0 bg-muted font-semibold">{footer}</tfoot>}
          </table>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums" aria-live="polite">
          {total <= pagination.pageSize ? `${total.toLocaleString('he-IL')} רשומות` : `${from.toLocaleString('he-IL')}–${to.toLocaleString('he-IL')} מתוך ${total.toLocaleString('he-IL')}`}
        </span>
        <div className="flex items-center gap-1">
          {exportName && (
            <Button variant="ghost" size="sm" onClick={exportCsv}><Download />ייצוא ל-CSV</Button>
          )}
          {(pageCount > 1 || total > PAGE_SIZES[0]) && (
            <>
              <label className="flex items-center gap-1 ps-2">
                <span>שורות בעמוד</span>
                <select
                  value={pagination.pageSize}
                  onChange={(e) => setPagination({ pageIndex: 0, pageSize: Number(e.target.value) })}
                  className="h-8 rounded-md border border-input bg-card px-1.5 text-xs text-foreground pointer-coarse:h-11"
                >
                  {sizeOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <Button variant="ghost" size="icon-sm" aria-label="העמוד הקודם" disabled={pageIndex === 0} onClick={() => table.previousPage()}><ChevronRight /></Button>
              <span className="min-w-14 text-center tabular-nums">{pageIndex + 1} / {pageCount}</span>
              <Button variant="ghost" size="icon-sm" aria-label="העמוד הבא" disabled={pageIndex >= pageCount - 1} onClick={() => table.nextPage()}><ChevronLeft /></Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export function TableSkeleton({ columns = 5, rows = 6 }: { columns?: number; rows?: number }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card" aria-busy="true" aria-label="טוען נתונים">
      <div className="flex gap-4 border-b border-border bg-muted px-3 py-3">
        {Array.from({ length: columns }).map((_, i) => <Skeleton key={i} className="h-3 flex-1" />)}
      </div>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex gap-4 border-b border-border px-3 py-3 last:border-b-0">
          {Array.from({ length: columns }).map((_, i) => <Skeleton key={i} className={`h-3.5 flex-1 ${i === 0 ? 'max-w-40' : ''}`} />)}
        </div>
      ))}
    </div>
  )
}

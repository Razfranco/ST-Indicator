import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Pencil, Plus, Receipt, Repeat, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { useExpenses } from '../../lib/useExpenses'
import { useFixedExpenses } from '../../lib/useFixedExpenses'
import { countFixedExpenseOccurrences, currentMonthKey, monthKeyOf } from '../../lib/businessStats'
import { formatDate, formatILS } from '../../lib/format'
import { expenseAmount, grossAmount } from '../../lib/vat'
import { VatCreditNote, VatToggle } from './BillingEditPanel'
import { Field, inputClass } from '../../components/BusinessFormControls'
import { PageHeader } from '../../components/page/PageHeader'
import { SidePanel } from '../../components/page/SidePanel'
import { RowActions } from '../../components/page/RowActions'
import { KpiGrid, KpiTile } from '../../components/page/KpiTile'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Alert, AlertDescription } from '../../components/ui/alert'
import { Card } from '../../components/ui/card'
import { Skeleton } from '../../components/ui/skeleton'
import { Checkbox } from '../../components/ui/checkbox'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import { EmptyState } from '../../components/EmptyState'
import { BulkActionBar } from '../../components/BulkActionBar'
import { toast } from '../../components/ui/toast'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../components/ui/alert-dialog'
import type { AdditionalExpense, FixedExpense, FixedExpenseRecurrence } from '../../types/business.types'
import { isRowOpenClick } from '../../lib/rowClick'

const RECURRENCES: FixedExpenseRecurrence[] = ['weekly', 'monthly', 'yearly']
const recurrenceLabel: Record<FixedExpenseRecurrence, string> = {
  weekly: 'שבועי',
  monthly: 'חודשי',
  yearly: 'שנתי',
}

interface FormState {
  expense_name: string
  amount: string
  note: string
  expense_month: string
  includes_vat: boolean
  previous_vat?: number
}

function emptyForm(): FormState {
  return { expense_name: '', amount: '', note: '', expense_month: currentMonthKey(), includes_vat: false }
}

function toForm(expense: AdditionalExpense): FormState {
  return {
    expense_name: expense.expense_name,
    amount: String(grossAmount(expense.amount, expense.vat_amount)),
    note: expense.note,
    expense_month: monthKeyOf(expense.expense_month),
    includes_vat: Number(expense.vat_amount ?? 0) > 0,
    previous_vat: expense.vat_amount,
  }
}

interface FixedFormState {
  expense_name: string
  amount: string
  recurrence: FixedExpenseRecurrence
  start_date: string
  note: string
  includes_vat: boolean
  previous_vat?: number
}

function todayDateInput(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function emptyFixedForm(): FixedFormState {
  return { expense_name: '', amount: '', recurrence: 'monthly', start_date: todayDateInput(), note: '', includes_vat: false }
}

function toFixedForm(expense: FixedExpense): FixedFormState {
  return {
    expense_name: expense.expense_name,
    amount: String(grossAmount(expense.amount, expense.vat_amount)),
    recurrence: expense.recurrence,
    start_date: expense.start_date,
    note: expense.note ?? '',
    includes_vat: Number(expense.vat_amount ?? 0) > 0,
    previous_vat: expense.vat_amount,
  }
}

type PendingDelete = { kind: 'variable' | 'fixed'; ids: string[] }

export function ExpensesPage() {
  const { expenses, loading, error: loadError } = useExpenses()
  const { fixedExpenses, loading: loadingFixed, error: loadFixedError } = useFixedExpenses()
  const [searchParams, setSearchParams] = useSearchParams()

  const [filterMonth, setFilterMonth] = useState(searchParams.get('month') ?? currentMonthKey())

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set())
  const [actionError, setActionError] = useState<string | null>(null)

  const [editingFixedId, setEditingFixedId] = useState<string | null>(null)
  const [fixedForm, setFixedForm] = useState<FixedFormState>(emptyFixedForm)
  const [savingFixed, setSavingFixed] = useState(false)
  const [fixedActionError, setFixedActionError] = useState<string | null>(null)

  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null)
  const [variableOpen, setVariableOpen] = useState(false)
  const [fixedOpen, setFixedOpen] = useState(false)

  const [selectedVariableIds, setSelectedVariableIds] = useState<Set<string>>(new Set())
  const [selectedFixedIds, setSelectedFixedIds] = useState<Set<string>>(new Set())

  const error = loadError ?? actionError ?? loadFixedError ?? fixedActionError

  useEffect(() => {
    const next = new URLSearchParams()
    if (filterMonth && filterMonth !== currentMonthKey()) next.set('month', filterMonth)
    setSearchParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterMonth])

  const filtered = useMemo(
    () => expenses.filter((e) => monthKeyOf(e.expense_month) === filterMonth),
    [expenses, filterMonth],
  )
  const variableTotal = useMemo(() => filtered.reduce((sum, e) => sum + e.amount, 0), [filtered])

  const { monthStart, monthEnd } = useMemo(() => {
    const [y, m] = filterMonth.split('-').map(Number)
    return {
      monthStart: new Date(y, m - 1, 1),
      monthEnd: new Date(y, m, 0, 23, 59, 59, 999),
    }
  }, [filterMonth])

  const fixedThisMonth = useMemo(
    () =>
      fixedExpenses
        .map((fe) => {
          const occurrences = countFixedExpenseOccurrences(fe.start_date, fe.recurrence, monthStart, monthEnd)
          return { expense: fe, occurrences, contribution: occurrences * fe.amount }
        })
        .filter((row) => row.occurrences > 0),
    [fixedExpenses, monthStart, monthEnd],
  )
  const fixedTotal = useMemo(
    () => fixedThisMonth.reduce((sum, row) => sum + row.contribution, 0),
    [fixedThisMonth],
  )

  const total = variableTotal + fixedTotal

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  function startEdit(expense: AdditionalExpense) {
    setEditingId(expense.id)
    setForm(toForm(expense))
    setActionError(null)
    setVariableOpen(true)
  }

  function startCreate() {
    setEditingId(null)
    setForm({ ...emptyForm(), expense_month: filterMonth })
    setActionError(null)
    setVariableOpen(true)
  }

  function cancelEdit() {
    setVariableOpen(false)
    setEditingId(null)
    setForm(emptyForm())
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setActionError(null)

    const payload = {
      expense_name: form.expense_name.trim(),
      ...expenseAmount(Number(form.amount), form.includes_vat, form.previous_vat),
      note: form.note.trim(),
      expense_month: `${form.expense_month}-01`,
    }

    const query = editingId
      ? supabase.from('additional_expenses').update(payload).eq('id', editingId)
      : supabase.from('additional_expenses').insert(payload)

    const { error } = await query
    setSaving(false)

    if (error) {
      setActionError(error.message)
      toast.add({ title: 'שגיאה בשמירת ההוצאה', description: error.message, type: 'error' })
      return
    }
    toast.add({ title: editingId ? 'ההוצאה עודכנה בהצלחה' : 'ההוצאה נוספה בהצלחה', type: 'success' })
    cancelEdit()
  }

  function updateFixed<K extends keyof FixedFormState>(key: K, value: FixedFormState[K]) {
    setFixedForm((f) => ({ ...f, [key]: value }))
  }

  function startEditFixed(expense: FixedExpense) {
    setEditingFixedId(expense.id)
    setFixedForm(toFixedForm(expense))
    setFixedActionError(null)
    setFixedOpen(true)
  }

  function startCreateFixed() {
    setEditingFixedId(null)
    setFixedForm(emptyFixedForm())
    setFixedActionError(null)
    setFixedOpen(true)
  }

  function cancelEditFixed() {
    setFixedOpen(false)
    setEditingFixedId(null)
    setFixedForm(emptyFixedForm())
  }

  async function handleSubmitFixed(e: FormEvent) {
    e.preventDefault()
    setSavingFixed(true)
    setFixedActionError(null)

    const payload = {
      expense_name: fixedForm.expense_name.trim(),
      ...expenseAmount(Number(fixedForm.amount), fixedForm.includes_vat, fixedForm.previous_vat),
      recurrence: fixedForm.recurrence,
      start_date: fixedForm.start_date,
      note: fixedForm.note.trim() || null,
    }

    const query = editingFixedId
      ? supabase.from('fixed_expenses').update(payload).eq('id', editingFixedId)
      : supabase.from('fixed_expenses').insert(payload)

    const { error } = await query
    setSavingFixed(false)

    if (error) {
      setFixedActionError(error.message)
      toast.add({ title: 'שגיאה בשמירת ההוצאה הקבועה', description: error.message, type: 'error' })
      return
    }
    toast.add({ title: editingFixedId ? 'ההוצאה הקבועה עודכנה בהצלחה' : 'ההוצאה הקבועה נוספה בהצלחה', type: 'success' })
    cancelEditFixed()
  }

  async function confirmPendingDelete() {
    if (!pendingDelete) return
    const { kind, ids } = pendingDelete
    const table = kind === 'fixed' ? 'fixed_expenses' : 'additional_expenses'

    setDeletingIds(new Set(ids))
    const { error } = await supabase.from(table).delete().in('id', ids)
    setDeletingIds(new Set())
    setPendingDelete(null)

    if (error) {
      toast.add({ title: 'שגיאה במחיקה', description: error.message, type: 'error' })
      if (kind === 'fixed') setFixedActionError(error.message)
      else setActionError(error.message)
      return
    }

    toast.add({
      title: ids.length > 1 ? `${ids.length} הוצאות נמחקו` : 'ההוצאה נמחקה',
      type: 'success',
    })

    if (kind === 'fixed') {
      setSelectedFixedIds((prev) => {
        const next = new Set(prev)
        for (const id of ids) next.delete(id)
        return next
      })
    } else {
      setSelectedVariableIds((prev) => {
        const next = new Set(prev)
        for (const id of ids) next.delete(id)
        return next
      })
    }
  }

  function toggleFixedSelected(id: string, checked: boolean) {
    setSelectedFixedIds((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }
  const allFixedSelected = fixedExpenses.length > 0 && fixedExpenses.every((fe) => selectedFixedIds.has(fe.id))
  function toggleAllFixedSelected(checked: boolean) {
    setSelectedFixedIds((prev) => {
      const next = new Set(prev)
      for (const fe of fixedExpenses) {
        if (checked) next.add(fe.id)
        else next.delete(fe.id)
      }
      return next
    })
  }

  function toggleVariableSelected(id: string, checked: boolean) {
    setSelectedVariableIds((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }
  const allVariableSelected = filtered.length > 0 && filtered.every((e) => selectedVariableIds.has(e.id))
  function toggleAllVariableSelected(checked: boolean) {
    setSelectedVariableIds((prev) => {
      const next = new Set(prev)
      for (const e of filtered) {
        if (checked) next.add(e.id)
        else next.delete(e.id)
      }
      return next
    })
  }

  const contributionById = new Map(fixedThisMonth.map((r) => [r.expense.id, r]))
  const monthLabel = new Date(`${filterMonth}-01T12:00:00`).toLocaleDateString('he-IL', { month: 'long', year: 'numeric' })

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="הוצאות"
        description="הוצאות קבועות נספרות אוטומטית בכל תקופה; הוצאות משתנות נרשמות לפי חודש."
        actions={<>
          <Button variant="outline" size="lg" onClick={startCreateFixed}><Repeat />הוצאה קבועה</Button>
          <Button size="lg" onClick={startCreate}><Plus />הוצאה משתנה</Button>
        </>}
      />

      {error && (
        <Alert variant="destructive">
          <AlertDescription className="text-destructive">{error}</AlertDescription>
        </Alert>
      )}

      <MonthSwitcher value={filterMonth} onChange={setFilterMonth} />

      <KpiGrid>
        <KpiTile label={`סה״כ הוצאות · ${monthLabel}`} value={formatILS(-total)} tone={total ? 'negative' : 'neutral'} icon={<Receipt />} loading={loading || loadingFixed} />
        <KpiTile label="הוצאות משתנות" value={formatILS(-variableTotal)} tone={variableTotal ? 'negative' : 'neutral'} hint={`${filtered.length} רשומות`} loading={loading} />
        <KpiTile label="הוצאות קבועות" value={formatILS(-fixedTotal)} tone={fixedTotal ? 'negative' : 'neutral'} hint={`${fixedThisMonth.length} חלות החודש`} loading={loadingFixed} />
        <KpiTile label="הוצאות קבועות פעילות" value={fixedExpenses.length} icon={<Repeat />} loading={loadingFixed} />
      </KpiGrid>

      <Card className="gap-0 overflow-hidden p-0 shadow-xs">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">הוצאות משתנות · {monthLabel}</h2>
          <span className="text-sm font-semibold text-destructive tabular-nums" dir="ltr">{formatILS(-variableTotal)}</span>
        </div>
        <BulkActionBar count={selectedVariableIds.size} onClear={() => setSelectedVariableIds(new Set())}>
          <Button variant="destructive" size="sm" onClick={() => setPendingDelete({ kind: 'variable', ids: Array.from(selectedVariableIds) })}>
            <Trash2 />מחיקת נבחרים
          </Button>
        </BulkActionBar>
        {loading ? (
          <div className="p-4"><Skeleton className="h-24 w-full rounded-lg" /></div>
        ) : filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState icon={Receipt} title="אין הוצאות משתנות בחודש הזה" description="הוצאה חד-פעמית (פרסום, ציוד, ספק) נרשמת כאן." action={<Button onClick={startCreate}><Plus />הוספת הוצאה משתנה</Button>} />
          </div>
        ) : (
          <Table>
            <TableHeader className="bg-muted/60">
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-10">
                  <Checkbox checked={allVariableSelected} onCheckedChange={toggleAllVariableSelected} aria-label="בחירת הכל" />
                </TableHead>
                <TableHead>הוצאה</TableHead>
                <TableHead>סכום</TableHead>
                <TableHead className="hidden sm:table-cell">הערה</TableHead>
                <TableHead className="w-10"><span className="sr-only">פעולות</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((e) => (
                <TableRow key={e.id} className="cursor-pointer" onClick={(ev) => { if (isRowOpenClick(ev)) startEdit(e) }} data-state={selectedVariableIds.has(e.id) ? 'selected' : undefined}>
                  <TableCell onClick={(ev) => ev.stopPropagation()}>
                    <Checkbox checked={selectedVariableIds.has(e.id)} onCheckedChange={(checked: boolean) => toggleVariableSelected(e.id, checked)} aria-label={`בחירת ${e.expense_name}`} />
                  </TableCell>
                  <TableCell className="font-medium text-foreground">
                    {e.expense_name}
                    {e.note && <span className="block text-xs font-normal text-muted-foreground sm:hidden">{e.note}</span>}
                  </TableCell>
                  <TableCell className="font-medium text-destructive" dir="ltr" style={{ textAlign: 'right' }}>
                    {formatILS(-e.amount, 2)}
                    <VatCreditNote amount={e.amount} vat={e.vat_amount} />
                  </TableCell>
                  <TableCell className="hidden max-w-80 truncate text-muted-foreground sm:table-cell">{e.note || '—'}</TableCell>
                  <TableCell onClick={(ev) => ev.stopPropagation()}>
                    <RowActions label={e.expense_name} actions={[
                      { label: 'עריכה', icon: <Pencil />, onSelect: () => startEdit(e) },
                      { label: 'מחיקה', icon: <Trash2 />, destructive: true, disabled: deletingIds.has(e.id), onSelect: () => setPendingDelete({ kind: 'variable', ids: [e.id] }) },
                    ]} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <Card className="gap-0 overflow-hidden p-0 shadow-xs">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">הוצאות קבועות</h2>
          <span className="text-xs text-muted-foreground">בחודש הנבחר: <span className="font-semibold text-destructive tabular-nums" dir="ltr">{formatILS(-fixedTotal)}</span></span>
        </div>
        <BulkActionBar count={selectedFixedIds.size} onClear={() => setSelectedFixedIds(new Set())}>
          <Button variant="destructive" size="sm" onClick={() => setPendingDelete({ kind: 'fixed', ids: Array.from(selectedFixedIds) })}>
            <Trash2 />מחיקת נבחרים
          </Button>
        </BulkActionBar>
        {loadingFixed ? (
          <div className="p-4"><Skeleton className="h-24 w-full rounded-lg" /></div>
        ) : fixedExpenses.length === 0 ? (
          <div className="p-4">
            <EmptyState icon={Repeat} title="אין הוצאות קבועות" description="מנויים, שכירות, תוכנות — נספרים אוטומטית בכל תקופה מתאריך ההתחלה." action={<Button variant="outline" onClick={startCreateFixed}><Plus />הוספת הוצאה קבועה</Button>} />
          </div>
        ) : (
          <Table>
            <TableHeader className="bg-muted/60">
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-10">
                  <Checkbox checked={allFixedSelected} onCheckedChange={toggleAllFixedSelected} aria-label="בחירת הכל" />
                </TableHead>
                <TableHead>הוצאה</TableHead>
                <TableHead>סכום</TableHead>
                <TableHead>תדירות</TableHead>
                <TableHead className="hidden md:table-cell">מתאריך</TableHead>
                <TableHead className="hidden sm:table-cell">בחודש הנבחר</TableHead>
                <TableHead className="hidden lg:table-cell">הערה</TableHead>
                <TableHead className="w-10"><span className="sr-only">פעולות</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {fixedExpenses.map((fe) => {
                const month = contributionById.get(fe.id)
                return (
                  <TableRow key={fe.id} className="cursor-pointer" onClick={(ev) => { if (isRowOpenClick(ev)) startEditFixed(fe) }} data-state={selectedFixedIds.has(fe.id) ? 'selected' : undefined}>
                    <TableCell onClick={(ev) => ev.stopPropagation()}>
                      <Checkbox checked={selectedFixedIds.has(fe.id)} onCheckedChange={(checked: boolean) => toggleFixedSelected(fe.id, checked)} aria-label={`בחירת ${fe.expense_name}`} />
                    </TableCell>
                    <TableCell className="font-medium text-foreground">{fe.expense_name}</TableCell>
                    <TableCell className="text-destructive" dir="ltr" style={{ textAlign: 'right' }}>
                      {formatILS(-fe.amount, 2)}
                      <VatCreditNote amount={fe.amount} vat={fe.vat_amount} />
                    </TableCell>
                    <TableCell><Badge variant="outline" className="border-transparent bg-muted text-muted-foreground">{recurrenceLabel[fe.recurrence]}</Badge></TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">{formatDate(fe.start_date)}</TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell" dir="ltr" style={{ textAlign: 'right' }}>
                      {month ? `${formatILS(-month.contribution)}${month.occurrences > 1 ? ` (×${month.occurrences})` : ''}` : '—'}
                    </TableCell>
                    <TableCell className="hidden max-w-60 truncate text-muted-foreground lg:table-cell">{fe.note || '—'}</TableCell>
                    <TableCell onClick={(ev) => ev.stopPropagation()}>
                      <RowActions label={fe.expense_name} actions={[
                        { label: 'עריכה', icon: <Pencil />, onSelect: () => startEditFixed(fe) },
                        { label: 'מחיקה', icon: <Trash2 />, destructive: true, disabled: deletingIds.has(fe.id), onSelect: () => setPendingDelete({ kind: 'fixed', ids: [fe.id] }) },
                      ]} />
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </Card>

      <SidePanel
        open={variableOpen}
        onClose={cancelEdit}
        title={editingId ? 'עריכת הוצאה משתנה' : 'הוצאה משתנה חדשה'}
        description="הוצאה חד-פעמית שנרשמת לחודש מסוים."
        footer={<>
          <Button type="submit" form="variable-expense-form" size="lg" disabled={saving}>{saving ? 'שומר…' : editingId ? 'שמירת שינויים' : 'הוספת הוצאה'}</Button>
          <Button type="button" variant="ghost" size="lg" onClick={cancelEdit}>ביטול</Button>
        </>}
      >
        <form id="variable-expense-form" onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {actionError && <Alert variant="destructive" className="sm:col-span-2"><AlertDescription className="text-destructive">{actionError}</AlertDescription></Alert>}
          <div className="sm:col-span-2">
            <Field label="הוצאה" required>
              <input type="text" required autoFocus value={form.expense_name} onChange={(e) => update('expense_name', e.target.value)} className={inputClass} />
            </Field>
          </div>
          <Field label="סכום (₪)" required>
            <input type="number" inputMode="decimal" step="any" required value={form.amount} onChange={(e) => update('amount', e.target.value)} className={inputClass} dir="ltr" />
          </Field>
          <Field label="חודש" required>
            <input type="month" required value={form.expense_month} onChange={(e) => update('expense_month', e.target.value)} className={inputClass} />
          </Field>
          <div className="sm:col-span-2">
            <VatToggle kind="expense" checked={form.includes_vat} amount={form.amount} onChange={(v) => update('includes_vat', v)} />
          </div>
          <div className="sm:col-span-2">
            <Field label="הערה" required>
              <textarea required rows={2} value={form.note} onChange={(e) => update('note', e.target.value)} className={inputClass + ' h-auto'} />
            </Field>
          </div>
        </form>
      </SidePanel>

      <SidePanel
        open={fixedOpen}
        onClose={cancelEditFixed}
        title={editingFixedId ? 'עריכת הוצאה קבועה' : 'הוצאה קבועה חדשה'}
        description="נספרת אוטומטית בכל שבוע/חודש/שנה מתאריך ההתחלה — אין צורך להזין מחדש."
        footer={<>
          <Button type="submit" form="fixed-expense-form" size="lg" disabled={savingFixed}>{savingFixed ? 'שומר…' : editingFixedId ? 'שמירת שינויים' : 'הוספת הוצאה קבועה'}</Button>
          <Button type="button" variant="ghost" size="lg" onClick={cancelEditFixed}>ביטול</Button>
        </>}
      >
        <form id="fixed-expense-form" onSubmit={handleSubmitFixed} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {fixedActionError && <Alert variant="destructive" className="sm:col-span-2"><AlertDescription className="text-destructive">{fixedActionError}</AlertDescription></Alert>}
          <div className="sm:col-span-2">
            <Field label="הוצאה" required>
              <input type="text" required autoFocus value={fixedForm.expense_name} onChange={(e) => updateFixed('expense_name', e.target.value)} className={inputClass} />
            </Field>
          </div>
          <Field label="סכום (₪)" required>
            <input type="number" inputMode="decimal" step="any" required value={fixedForm.amount} onChange={(e) => updateFixed('amount', e.target.value)} className={inputClass} dir="ltr" />
          </Field>
          <Field label="תקופת חידוש" required>
            <select value={fixedForm.recurrence} onChange={(e) => updateFixed('recurrence', e.target.value as FixedExpenseRecurrence)} className={inputClass}>
              {RECURRENCES.map((r) => <option key={r} value={r}>{recurrenceLabel[r]}</option>)}
            </select>
          </Field>
          <Field label="תאריך התחלה" required>
            <input type="date" required value={fixedForm.start_date} onChange={(e) => updateFixed('start_date', e.target.value)} className={inputClass} />
          </Field>
          <div className="sm:col-span-2">
            <VatToggle kind="expense" checked={fixedForm.includes_vat} amount={fixedForm.amount} onChange={(v) => updateFixed('includes_vat', v)} />
          </div>
          <Field label="הערה">
            <input type="text" value={fixedForm.note} onChange={(e) => updateFixed('note', e.target.value)} className={inputClass} />
          </Field>
        </form>
      </SidePanel>

      <AlertDialog open={pendingDelete != null} onOpenChange={(next: boolean) => !next && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{(pendingDelete?.ids.length ?? 0) > 1 ? 'מחיקת הוצאות' : 'מחיקת הוצאה'}</AlertDialogTitle>
            <AlertDialogDescription>
              פעולה זו אינה הפיכה. למחוק{' '}
              {(pendingDelete?.ids.length ?? 0) > 1 ? `${pendingDelete?.ids.length} הוצאות נבחרות` : 'את ההוצאה'}?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ביטול</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={confirmPendingDelete}>
              מחיקה
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** מעבר בין חודשים: חודש קודם / הבא + חזרה לחודש הנוכחי */
function MonthSwitcher({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const label = new Date(`${value}-01T12:00:00`).toLocaleDateString('he-IL', { month: 'long', year: 'numeric' })
  const isCurrent = value === currentMonthKey()
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex items-center rounded-lg border border-border bg-card shadow-xs">
        <Button variant="ghost" size="icon" aria-label="החודש הקודם" onClick={() => onChange(shiftMonth(value, -1))}><ChevronRight /></Button>
        <span className="min-w-32 px-2 text-center text-sm font-semibold">{label}</span>
        <Button variant="ghost" size="icon" aria-label="החודש הבא" onClick={() => onChange(shiftMonth(value, 1))}><ChevronLeft /></Button>
      </div>
      {!isCurrent && <Button variant="ghost" size="sm" onClick={() => onChange(currentMonthKey())}>לחודש הנוכחי</Button>}
    </div>
  )
}

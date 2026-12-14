import { formatTrialExpiry } from '../../lib/format'
import { useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Pencil, Plus, Trash2, UserPlus } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { useLeads } from '../../lib/useLeads'
import { ActiveflowSyncControl } from './ActiveflowSyncControl'
import { useLeadConversions } from '../../lib/useJourney'
import { useWebsitePurchases } from '../../lib/useWebsitePurchases'
import { StatusBadge } from '../../components/page/StatusBadge'
import { Field, inputClass, SortHeader, CardField } from '../../components/BusinessFormControls'
import { PageHeader } from '../../components/page/PageHeader'
import { SidePanel } from '../../components/page/SidePanel'
import { FilterBar, FilterInput, FilterSearch, FilterSelect } from '../../components/page/FilterBar'
import { RowActions } from '../../components/page/RowActions'
import type { RowAction } from '../../components/page/RowActions'
import type { SortDir } from '../../components/BusinessFormControls'
import { Card } from '../../components/ui/card'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Alert, AlertDescription } from '../../components/ui/alert'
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
import { followUpCountdown, leadNeedsAttention } from '../../lib/businessStats'
import type { Lead, LeadStatus, TrialOutcome } from '../../types/business.types'
import { TRIAL_PHASES, trialExpired, trialPhase, trialPhaseClass, trialPhaseLabel } from '../../lib/trialPhase'
import { isRowOpenClick } from '../../lib/rowClick'

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const STATUSES: LeadStatus[] = ['relevant', 'not_relevant', 'trial_week']
const statusLabel: Record<LeadStatus, string> = {
  relevant: 'רלוונטי',
  not_relevant: 'לא רלוונטי',
  trial_week: 'תקופת ניסיון',
}
const statusClass: Record<LeadStatus, string> = {
  relevant: 'bg-primary/10 text-primary',
  not_relevant: 'bg-muted text-muted-foreground',
  trial_week: 'bg-info-subtle text-info',
}
const statusButtonClass: Record<LeadStatus, string> = {
  relevant: 'bg-primary text-primary-foreground',
  not_relevant: 'bg-muted-foreground text-card',
  trial_week: 'bg-info text-card',
}

interface FormState {
  full_name: string
  phone: string
  source: string
  note: string
  follow_up: string
  follow_up_at: string
  status: LeadStatus
  trial_week_expiry: string
  trial_outcome: TrialOutcome | ''
  handled: boolean
}

const emptyForm: FormState = {
  full_name: '',
  phone: '',
  source: '',
  note: '',
  follow_up: '',
  follow_up_at: '',
  status: 'relevant',
  trial_week_expiry: '',
  trial_outcome: '',
  handled: false,
}

function toForm(lead: Lead): FormState {
  return {
    full_name: lead.full_name,
    phone: lead.phone,
    source: lead.source,
    note: lead.note ?? '',
    follow_up: lead.follow_up ?? '',
    follow_up_at: toDatetimeLocalValue(lead.follow_up_at),
    status: lead.status,
    trial_week_expiry: lead.trial_week_expiry ?? '',
    trial_outcome: lead.trial_outcome ?? '',
    handled: lead.handled,
  }
}

function toPayload(form: FormState) {
  return {
    full_name: form.full_name.trim(),
    phone: form.phone.trim(),
    source: form.source.trim(),
    note: form.note || null,
    follow_up: form.follow_up || null,
    follow_up_at: form.follow_up_at ? new Date(form.follow_up_at).toISOString() : null,
    status: form.status,
    trial_week_expiry: form.status === 'trial_week' ? form.trial_week_expiry || null : null,
    trial_outcome: form.status === 'trial_week' ? form.trial_outcome || null : null,
    handled: form.handled,
  }
}

type SortField = 'full_name' | 'source' | 'status' | 'follow_up_at' | 'trial_week_expiry'

function compareNullableTime(a: string | null, b: string | null): number {
  const at = a ? new Date(a).getTime() : Infinity
  const bt = b ? new Date(b).getTime() : Infinity
  return at - bt
}


function FollowUpCell({ followUpAt }: { followUpAt: string | null }) {
  if (!followUpAt) return <span className="text-muted-foreground">—</span>
  const countdown = followUpCountdown(followUpAt)
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-foreground" dir="ltr">
        {new Date(followUpAt).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}
      </span>
      <Badge
        variant="outline"
        className={`w-fit border-transparent ${
          countdown.overdue
            ? 'bg-destructive/10 text-destructive'
            : countdown.dueSoon
              ? 'bg-warning-subtle text-warning'
              : 'bg-muted text-muted-foreground'
        }`}
      >
        {countdown.label}
      </Badge>
    </div>
  )
}

/** סטטוס איש ניסיון: פעיל מוצג כתג; אחרי שפג — בחירה בין "פג ורכש" ל"פג ולא רכש" */
function TrialStatusControl({
  lead,
  onChange,
}: {
  lead: Lead
  onChange: (outcome: TrialOutcome | null) => Promise<void>
}) {
  const [saving, setSaving] = useState(false)
  const phase = trialPhase(lead)
  if (phase === 'active') {
    return (
      <Badge variant="outline" className={`border-transparent ${trialPhaseClass.active}`}>
        {trialPhaseLabel.active}
      </Badge>
    )
  }
  return (
    <select
      aria-label={`סטטוס ניסיון של ${lead.full_name}`}
      value={lead.trial_outcome ?? ''}
      disabled={saving}
      onChange={async (e) => {
        setSaving(true)
        try {
          await onChange((e.target.value || null) as TrialOutcome | null)
        } finally {
          setSaving(false)
        }
      }}
      className={`h-6 w-fit cursor-pointer rounded-full border-0 px-2 text-xs font-medium ${trialPhaseClass[phase]}`}
    >
      <option value="">{trialPhaseLabel.expired}</option>
      <option value="purchased">{trialPhaseLabel.purchased}</option>
      <option value="not_purchased">{trialPhaseLabel.not_purchased}</option>
    </select>
  )
}

/** ליד שהפך ללקוח: קישור לכרטיס הלקוח */
function ConvertedBadge({ personId }: { personId: string }) {
  return (
    <Link to={`/business/people/${personId}`} onClick={(e) => e.stopPropagation()} className="shrink-0 rounded-sm hover:opacity-80" title="לכרטיס הלקוח">
      <StatusBadge tone="positive">הפך ללקוח</StatusBadge>
    </Link>
  )
}

function LeadCard({
  lead: l,
  selected,
  onToggleSelected,
  onOpen,
  actions,
  externalActions,
  onTrialOutcome,
  convertedTo,
}: {
  lead: Lead
  selected: boolean
  onToggleSelected: (checked: boolean) => void
  onOpen?: () => void
  actions: ReactNode
  externalActions?: ReactNode
  onTrialOutcome?: (outcome: TrialOutcome | null) => Promise<void>
  convertedTo?: string
}) {
  const needsAttention = leadNeedsAttention(l)
  const notes = [l.follow_up, l.note].filter(Boolean).join(' · ')
  return (
    <Card
      onClick={onOpen ? (e) => { if (isRowOpenClick(e)) onOpen() } : undefined}
      className={`gap-2 p-3 shadow-xs ${onOpen ? 'cursor-pointer active:bg-muted/50' : ''} ${needsAttention ? 'shadow-[inset_-3px_0_0_var(--color-destructive)]' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <Checkbox checked={selected} onCheckedChange={onToggleSelected} aria-label={`בחירת ${l.full_name}`} />
          <span className="truncate font-medium text-foreground">{l.full_name}</span>
          {convertedTo && <ConvertedBadge personId={convertedTo} />}
        </div>
        <div onClick={(e) => e.stopPropagation()}>{actions}</div>
      </div>
      <div className="flex flex-wrap items-center gap-1" onClick={(e) => e.stopPropagation()}>
        {needsAttention && (
          <Badge variant="outline" className="border-transparent bg-destructive/10 text-destructive">דורש טיפול</Badge>
        )}
        {onTrialOutcome ? (
          <TrialStatusControl lead={l} onChange={onTrialOutcome} />
        ) : (
          <Badge variant="outline" className={`border-transparent ${statusClass[l.status]}`}>{statusLabel[l.status]}</Badge>
        )}
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
        <CardField label="טלפון"><span dir="ltr">{l.phone}</span></CardField>
        <CardField label="מקור">{l.source || '—'}</CardField>
        {l.status === 'trial_week' && <CardField label="תוקף ניסיון">{formatTrialExpiry(l.trial_week_expiry)}</CardField>}
        <CardField label="פולו-אפ"><FollowUpCell followUpAt={l.follow_up_at} /></CardField>
      </div>
      {notes && <p className="line-clamp-2 border-t border-border pt-2 text-xs text-muted-foreground">{notes}</p>}
      {externalActions && <div className="border-t border-border pt-2 text-xs" onClick={(e) => e.stopPropagation()}>{externalActions}</div>}
    </Card>
  )
}

function LeadFormFields({
  form,
  update,
}: {
  form: FormState
  update: <K extends keyof FormState>(key: K, value: FormState[K]) => void
}) {
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="שם מלא" required>
          <input
            type="text"
            required
            value={form.full_name}
            onChange={(e) => update('full_name', e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="טלפון" required>
          <input
            type="tel"
            dir="ltr"
            required
            value={form.phone}
            onChange={(e) => update('phone', e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="מקור" required hint="לדוגמה: אינסטגרם, המלצה">
          <input
            type="text"
            required
            value={form.source}
            onChange={(e) => update('source', e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="הערת פולו-אפ">
          <input
            type="text"
            value={form.follow_up}
            onChange={(e) => update('follow_up', e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="תאריך ושעה לפולו-אפ" hint="למשל: מועד לחזור אליו או שיחת מכירה שנקבעה">
          <input
            type="datetime-local"
            value={form.follow_up_at}
            onChange={(e) => update('follow_up_at', e.target.value)}
            className={inputClass}
          />
        </Field>
        <div className="sm:col-span-2">
        <Field label="סטטוס" required>
          <div className="flex gap-1 rounded-lg border border-input bg-muted p-1">
            {STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => update('status', s)}
                className={`flex-1 rounded-md py-2 text-sm font-semibold transition ${
                  form.status === s ? statusButtonClass[s] : 'text-muted-foreground'
                }`}
              >
                {statusLabel[s]}
              </button>
            ))}
          </div>
        </Field>
        </div>
        {form.status === 'trial_week' && (
          <Field label="תוקף תקופת ניסיון" required>
            <input
              type="date"
              required
              value={form.trial_week_expiry}
              onChange={(e) => update('trial_week_expiry', e.target.value)}
              className={inputClass}
            />
          </Field>
        )}
        {form.status === 'trial_week' && (form.trial_outcome || trialExpired(form)) && (
          <Field label="תוצאת תקופת הניסיון" hint="אחרי שתקופת הניסיון פגה">
            <select
              value={form.trial_outcome}
              onChange={(e) => update('trial_outcome', e.target.value as TrialOutcome | '')}
              className={inputClass}
            >
              <option value="">{trialPhaseLabel.expired}</option>
              <option value="purchased">{trialPhaseLabel.purchased}</option>
              <option value="not_purchased">{trialPhaseLabel.not_purchased}</option>
            </select>
          </Field>
        )}
      </div>
      <Field label="הערה">
        <textarea
          value={form.note}
          onChange={(e) => update('note', e.target.value)}
          rows={2}
          className={inputClass}
        />
      </Field>
      <label className="flex w-fit items-center gap-2 rounded-lg border border-input bg-card px-3 py-2">
        <input
          type="checkbox"
          checked={form.handled}
          onChange={(e) => update('handled', e.target.checked)}
          className="h-4 w-4 accent-primary"
        />
        <span className="text-sm text-foreground">טופל — לא דורש טיפול בחלונית ההתראות</span>
      </label>
    </>
  )
}

export type ExternalTrialRow = Lead & {
  actions: ReactNode
  onDelete: () => Promise<void>
  onOutcome: (outcome: TrialOutcome | null) => Promise<void>
}
const noExternalRows: ExternalTrialRow[] = []

export function LeadsPage({trialsOnly=false, externalTrials=noExternalRows}:{trialsOnly?:boolean; externalTrials?:ExternalTrialRow[]}) {
  const { leads: storedLeads, loading, error: loadError, reload: reloadLeads } = useLeads()
  const { orders: siteOrders } = useWebsitePurchases()
  const conversions = useLeadConversions(storedLeads, siteOrders)
  const leads = useMemo(() => trialsOnly ? [...storedLeads, ...externalTrials] : storedLeads, [storedLeads, externalTrials, trialsOnly])
  const externalById = new Map(externalTrials.map(row => [row.id, row]))
  const [searchParams, setSearchParams] = useSearchParams()

  const [form, setForm] = useState<FormState>({...emptyForm,status:trialsOnly?'trial_week':'relevant'})
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)

  const [editingLead, setEditingLead] = useState<Lead | null>(null)
  const [editForm, setEditForm] = useState<FormState>({...emptyForm,status:trialsOnly?'trial_week':'relevant'})
  const [savingEdit, setSavingEdit] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)

  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set())
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null)

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  const [nameFilter, setNameFilter] = useState(searchParams.get('name') ?? '')
  const [phoneFilter, setPhoneFilter] = useState(searchParams.get('phone') ?? '')
  const [sourceFilter, setSourceFilter] = useState(searchParams.get('source') ?? '')
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') ?? '')
  const [followUpFilter, setFollowUpFilter] = useState(searchParams.get('followUp') ?? '')

  const [sortField, setSortField] = useState<SortField | null>((searchParams.get('sort') as SortField) ?? null)
  const [sortDir, setSortDir] = useState<SortDir>((searchParams.get('dir') as SortDir) ?? 'asc')

  const error = loadError ?? actionError

  useEffect(() => {
    const next = new URLSearchParams()
    if (nameFilter) next.set('name', nameFilter)
    if (phoneFilter) next.set('phone', phoneFilter)
    if (sourceFilter) next.set('source', sourceFilter)
    if (statusFilter) next.set('status', statusFilter)
    if (followUpFilter) next.set('followUp', followUpFilter)
    if (sortField) next.set('sort', sortField)
    if (sortField) next.set('dir', sortDir)
    setSearchParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nameFilter, phoneFilter, sourceFilter, statusFilter, followUpFilter, sortField, sortDir])

  const sourceOptions = useMemo(
    () => Array.from(new Set(leads.map((l) => l.source).filter(Boolean))).sort(),
    [leads],
  )

  const filtered = useMemo(() => {
    return leads.filter((l) => {
      const showTrialLeads = trialsOnly || statusFilter === 'trial_week'
      if ((l.status === 'trial_week') !== showTrialLeads) return false
      if (nameFilter && !l.full_name.includes(nameFilter) && !l.phone.replace(/\D/g, '').includes(nameFilter.replace(/\D/g, '') || '\u0000')) return false
      if (phoneFilter && !l.phone.includes(phoneFilter)) return false
      if (sourceFilter && l.source !== sourceFilter) return false
      if (statusFilter && (trialsOnly ? trialPhase(l) : l.status) !== statusFilter) return false
      if (followUpFilter && !(l.follow_up ?? '').includes(followUpFilter)) return false
      return true
    })
  }, [leads, nameFilter, phoneFilter, sourceFilter, statusFilter, followUpFilter,trialsOnly])

  const sorted = useMemo(() => {
    if (!sortField) return filtered
    const copy = [...filtered]
    copy.sort((a, b) => {
      let cmp = 0
      switch (sortField) {
        case 'full_name':
          cmp = a.full_name.localeCompare(b.full_name, 'he')
          break
        case 'source':
          cmp = a.source.localeCompare(b.source, 'he')
          break
        case 'status':
          cmp = trialsOnly
            ? TRIAL_PHASES.indexOf(trialPhase(a)) - TRIAL_PHASES.indexOf(trialPhase(b))
            : statusLabel[a.status].localeCompare(statusLabel[b.status], 'he')
          break
        case 'follow_up_at':
          cmp = compareNullableTime(a.follow_up_at, b.follow_up_at)
          break
        case 'trial_week_expiry':
          cmp = compareNullableTime(a.trial_week_expiry, b.trial_week_expiry)
          break
      }
      return sortDir === 'asc' ? cmp : -cmp
    })
    return copy
  }, [filtered, sortField, sortDir, trialsOnly])

  function toggleSort(field: SortField) {
    if (field === sortField) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortDir('asc')
    }
  }

  function toggleSelected(id: string, checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const selectable = sorted
  const allVisibleSelected = selectable.length > 0 && selectable.every((l) => selectedIds.has(l.id))

  function toggleSelectAll(checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const l of selectable) {
        if (checked) next.add(l.id)
        else next.delete(l.id)
      }
      return next
    })
  }

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  function updateEdit<K extends keyof FormState>(key: K, value: FormState[K]) {
    setEditForm((f) => ({ ...f, [key]: value }))
  }

  function openEdit(lead: Lead) {
    setEditingLead(lead)
    setEditForm(toForm(lead))
    setEditError(null)
  }

  function closeEdit() {
    setEditingLead(null)
  }

  useEffect(() => {
    const focusId = searchParams.get('focus')
    if (!focusId) return
    const lead = leads.find((l) => l.id === focusId)
    if (!lead) return
    openEdit(lead)
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('focus')
        return next
      },
      { replace: true },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, leads])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setActionError(null)

    const { error } = await supabase.from('leads').insert(toPayload(form))
    setSaving(false)

    if (error) {
      setActionError(error.message)
      toast.add({ title: 'שגיאה בהוספת הליד', description: error.message, type: 'error' })
      return
    }
    toast.add({ title: 'הליד נוסף בהצלחה', type: 'success' })
    setForm({...emptyForm,status:trialsOnly?'trial_week':'relevant'})
    setCreateOpen(false)
  }

  async function handleEditSubmit(e: FormEvent) {
    e.preventDefault()
    if (!editingLead) return
    setSavingEdit(true)
    setEditError(null)

    const payload = toPayload(editForm)
    // פולו-אפ חדש שהוזז לעתיד ("הארכת תוקף") מאפס את "טופל" — זו הודעה חדשה שעדיין לא נסגרה.
    if (
      payload.follow_up_at &&
      payload.follow_up_at !== editingLead.follow_up_at &&
      new Date(payload.follow_up_at) > new Date()
    ) {
      payload.handled = false
    }

    const { error } = await supabase.from('leads').update(payload).eq('id', editingLead.id)
    setSavingEdit(false)

    if (error) {
      setEditError(error.message)
      toast.add({ title: 'שגיאה בעדכון הליד', description: error.message, type: 'error' })
      return
    }
    toast.add({ title: 'הליד עודכן בהצלחה', type: 'success' })
    closeEdit()
  }

  async function setTrialOutcome(lead: Lead, outcome: TrialOutcome | null) {
    setActionError(null)
    try {
      const external = externalById.get(lead.id)
      if (external) await external.onOutcome(outcome)
      else {
        const { error } = await supabase.from('leads').update({ trial_outcome: outcome }).eq('id', lead.id)
        if (error) throw new Error(error.message)
      }
      toast.add({ title: `${lead.full_name}: ${trialPhaseLabel[outcome ?? 'expired']}`, type: 'success' })
    } catch (e) {
      const message = (e as Error).message
      setActionError(message)
      toast.add({ title: 'שגיאה בעדכון סטטוס הניסיון', description: message, type: 'error' })
    }
  }

  const phaseCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const l of leads) if (l.status === 'trial_week') counts[trialPhase(l)] = (counts[trialPhase(l)] ?? 0) + 1
    return counts
  }, [leads])

  async function handleDeleteMany(ids: string[]) {
    setDeletingIds(new Set(ids))
    setActionError(null)
    const deleted = new Set<string>()
    const failures: string[] = []
    const localIds = ids.filter(id => !externalById.has(id))
    try {
      for (const id of ids.filter(id => externalById.has(id))) {
        try { await externalById.get(id)!.onDelete(); deleted.add(id) }
        catch (e) { failures.push((e as Error).message) }
      }
      if (localIds.length) {
        const { error } = await supabase.from('leads').delete().in('id', localIds)
        if (error) failures.push(error.message)
        else localIds.forEach(id => deleted.add(id))
      }
      if (deleted.size) toast.add({ title: `${deleted.size} רשומות הוסרו`, type: 'success' })
      if (failures.length) {
        const message = failures.join(' · ')
        setActionError(message)
        toast.add({ title: 'חלק מהרשומות לא נמחקו', description: message, type: 'error' })
      }
      setSelectedIds(prev => new Set([...prev].filter(id => !deleted.has(id))))
    } finally {
      setDeletingIds(new Set())
      setPendingDeleteIds(null)
    }
  }

  const noun = trialsOnly ? 'איש ניסיון' : 'ליד'
  const activeFilters = [nameFilter, phoneFilter, sourceFilter, statusFilter, followUpFilter].filter(Boolean).length
  function clearFilters() {
    setNameFilter(''); setPhoneFilter(''); setSourceFilter(''); setStatusFilter(''); setFollowUpFilter('')
  }
  function rowActions(l: Lead) {
    const actions: RowAction[] = []
    if (!externalById.has(l.id)) actions.push({ label: 'עריכה', icon: <Pencil />, onSelect: () => openEdit(l) })
    actions.push({ label: 'מחיקה', icon: <Trash2 />, destructive: true, disabled: deletingIds.has(l.id), onSelect: () => setPendingDeleteIds([l.id]) })
    return <RowActions label={l.full_name} actions={actions} />
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        level={trialsOnly ? 2 : 1}
        title={trialsOnly ? 'אנשי תקופת ניסיון' : 'לידים'}
        count={filtered.length}
        description={trialsOnly ? 'מי שנמצא בתקופת ניסיון, ומה קרה אחרי שהיא פגה.' : 'פניות חדשות, מועדי פולו-אפ ומה דורש טיפול.'}
        actions={<Button size="lg" onClick={() => { setActionError(null); setCreateOpen(true) }}><Plus />{trialsOnly ? 'הוספת איש ניסיון' : 'ליד חדש'}</Button>}
      >
        {!trialsOnly && <ActiveflowSyncControl onComplete={reloadLeads} />}
        {trialsOnly && (
          <div className="flex flex-wrap gap-2">
            {TRIAL_PHASES.map((phase) => (
              <button
                key={phase}
                type="button"
                aria-pressed={statusFilter === phase}
                onClick={() => setStatusFilter(statusFilter === phase ? '' : phase)}
                className={`rounded-full px-3 py-1 text-sm font-medium tabular-nums transition ${trialPhaseClass[phase]} ${
                  statusFilter === phase ? 'ring-2 ring-ring' : 'opacity-90 hover:opacity-100'
                }`}
              >
                {trialPhaseLabel[phase]} · {phaseCounts[phase] ?? 0}
              </button>
            ))}
          </div>
        )}
      </PageHeader>

      {error && (
        <Alert variant="destructive">
          <AlertDescription className="text-destructive">{error}</AlertDescription>
        </Alert>
      )}

      <FilterBar active={activeFilters} onClear={clearFilters} summary={activeFilters ? `מוצגים ${sorted.length} מתוך ${leads.filter(l => (l.status === 'trial_week') === (trialsOnly || statusFilter === 'trial_week')).length}` : undefined} more={<>
        <FilterSelect label="מקור" value={sourceFilter} onChange={setSourceFilter} options={sourceOptions.map((s) => ({ value: s, label: s }))} />
        <FilterSelect
          label="סטטוס"
          value={statusFilter}
          onChange={setStatusFilter}
          options={(trialsOnly ? TRIAL_PHASES : STATUSES).map((s) => ({
            value: s,
            label: trialsOnly ? trialPhaseLabel[s as keyof typeof trialPhaseLabel] : statusLabel[s as LeadStatus],
          }))}
        />
        <FilterInput label="הערת פולו-אפ" value={followUpFilter} onChange={setFollowUpFilter} />
        {phoneFilter && <FilterInput label="טלפון" value={phoneFilter} onChange={setPhoneFilter} dir="ltr" />}
        </>}>
        <FilterSearch value={nameFilter} onChange={setNameFilter} placeholder="חיפוש לפי שם או טלפון" />
      </FilterBar>

      <BulkActionBar count={selectedIds.size} onClear={() => setSelectedIds(new Set())}>
        <Button variant="destructive" size="sm" onClick={() => setPendingDeleteIds(Array.from(selectedIds))}>
          <Trash2 />מחיקת נבחרים
        </Button>
      </BulkActionBar>

      {loading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      ) : sorted.length === 0 ? (
        <EmptyState
          icon={UserPlus}
          title={activeFilters ? 'לא נמצאו תוצאות לסינון הזה' : trialsOnly ? 'אין אנשי ניסיון להצגה' : 'אין לידים עדיין'}
          description={activeFilters ? 'נסה/י לשנות או לנקות את הסינון.' : `כל ${noun} שתוסיף/י יופיע כאן, עם תזכורת לפולו-אפ.`}
          action={activeFilters
            ? <Button variant="outline" onClick={clearFilters}>נקה סינון</Button>
            : <Button onClick={() => setCreateOpen(true)}><Plus />{trialsOnly ? 'הוספת איש ניסיון' : 'הוספת ליד ראשון'}</Button>}
        />
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:hidden">
            {sorted.map((l) => (
              <LeadCard
                key={l.id}
                lead={l}
                selected={selectedIds.has(l.id)}
                onToggleSelected={(checked) => toggleSelected(l.id, checked)}
                onOpen={externalById.has(l.id) ? undefined : () => openEdit(l)}
                actions={rowActions(l)}
                externalActions={externalById.get(l.id)?.actions}
                onTrialOutcome={l.status === 'trial_week' ? (outcome) => setTrialOutcome(l, outcome) : undefined}
                convertedTo={conversions.get(l.id)}
              />
            ))}
          </div>

          <Card className="hidden overflow-hidden p-0 shadow-xs sm:block">
            <Table className="min-w-[980px]">
              <TableHeader className="bg-muted/60">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-10">
                    <Checkbox checked={allVisibleSelected} onCheckedChange={toggleSelectAll} aria-label="בחירת הכל" />
                  </TableHead>
                  <SortHeader label="שם מלא" field="full_name" current={sortField} dir={sortDir} onClick={toggleSort} />
                  <TableHead>טלפון</TableHead>
                  <SortHeader label="מקור" field="source" current={sortField} dir={sortDir} onClick={toggleSort} />
                  <SortHeader label="סטטוס" field="status" current={sortField} dir={sortDir} onClick={toggleSort} />
                  <SortHeader label="תוקף ניסיון" field="trial_week_expiry" current={sortField} dir={sortDir} onClick={toggleSort} />
                  <SortHeader label="פולו-אפ" field="follow_up_at" current={sortField} dir={sortDir} onClick={toggleSort} />
                  <TableHead>הערות</TableHead>
                  <TableHead className="w-10"><span className="sr-only">פעולות</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map((l) => {
                  const needsAttention = leadNeedsAttention(l)
                  const external = externalById.get(l.id)
                  const notes = [l.follow_up, l.note].filter(Boolean).join(' · ')
                  return (
                    <TableRow
                      key={l.id}
                      data-state={selectedIds.has(l.id) ? 'selected' : undefined}
                      onClick={external ? undefined : (e) => { if (isRowOpenClick(e)) openEdit(l) }}
                      className={`${external ? '' : 'cursor-pointer'} ${needsAttention ? 'shadow-[inset_-3px_0_0_var(--color-destructive)]' : ''}`}
                    >
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={selectedIds.has(l.id)}
                          onCheckedChange={(checked: boolean) => toggleSelected(l.id, checked)}
                          aria-label={`בחירת ${l.full_name}`}
                        />
                      </TableCell>
                      <TableCell className="font-medium text-foreground">
                        <span className="inline-flex flex-wrap items-center gap-2">
                          {l.full_name}
                          {conversions.get(l.id) && <ConvertedBadge personId={conversions.get(l.id)!} />}
                        </span>
                      </TableCell>
                      <TableCell className="text-muted-foreground" dir="ltr" style={{ textAlign: 'right' }}>{l.phone}</TableCell>
                      <TableCell className="text-muted-foreground">{l.source || '—'}</TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <div className="flex flex-wrap gap-1">
                          {needsAttention && (
                            <Badge variant="outline" className="border-transparent bg-destructive/10 text-destructive">דורש טיפול</Badge>
                          )}
                          {l.status === 'trial_week' ? (
                            <TrialStatusControl lead={l} onChange={(outcome) => setTrialOutcome(l, outcome)} />
                          ) : (
                            <Badge variant="outline" className={`border-transparent ${statusClass[l.status]}`}>{statusLabel[l.status]}</Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {l.status === 'trial_week' ? formatTrialExpiry(l.trial_week_expiry) : '—'}
                      </TableCell>
                      <TableCell><FollowUpCell followUpAt={l.follow_up_at} /></TableCell>
                      <TableCell className="max-w-72 truncate text-muted-foreground" title={notes || undefined}>{notes || '—'}</TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()} className="text-left">
                        <div className="flex items-center justify-end gap-2">
                          {external?.actions}
                          {rowActions(l)}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </Card>
        </>
      )}

      <SidePanel
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={trialsOnly ? 'הוספה לתקופת ניסיון' : 'ליד חדש'}
        description="שדות עם * הם חובה."
        footer={<>
          <Button type="submit" form="lead-create-form" size="lg" disabled={saving}>{saving ? 'שומר…' : trialsOnly ? 'הוספת איש ניסיון' : 'הוספת ליד'}</Button>
          <Button type="button" variant="ghost" size="lg" onClick={() => setCreateOpen(false)}>ביטול</Button>
        </>}
      >
        <form id="lead-create-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
          {actionError && <Alert variant="destructive"><AlertDescription className="text-destructive">{actionError}</AlertDescription></Alert>}
          <LeadFormFields form={form} update={update} />
        </form>
      </SidePanel>

      <SidePanel
        open={editingLead != null}
        onClose={closeEdit}
        title={editingLead ? editingLead.full_name : 'עריכת ליד'}
        description={trialsOnly ? 'עריכת איש ניסיון' : 'עריכת ליד'}
        footer={<>
          <Button type="submit" form="lead-edit-form" size="lg" disabled={savingEdit}>{savingEdit ? 'שומר…' : 'שמירת שינויים'}</Button>
          <Button type="button" variant="ghost" size="lg" onClick={closeEdit}>ביטול</Button>
          {editingLead && (
            <Button type="button" variant="destructive" size="lg" className="ms-auto" onClick={() => { const id = editingLead.id; closeEdit(); setPendingDeleteIds([id]) }}>
              <Trash2 />מחיקה
            </Button>
          )}
        </>}
      >
        <form id="lead-edit-form" onSubmit={handleEditSubmit} className="flex flex-col gap-4">
          {editError && (
            <Alert variant="destructive">
              <AlertDescription className="text-destructive">{editError}</AlertDescription>
            </Alert>
          )}
          <LeadFormFields form={editForm} update={updateEdit} />
        </form>
      </SidePanel>

      <AlertDialog open={pendingDeleteIds != null} onOpenChange={(next: boolean) => !next && setPendingDeleteIds(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{(pendingDeleteIds?.length ?? 0) > 1 ? (trialsOnly ? 'מחיקת אנשי ניסיון' : 'מחיקת לידים') : (trialsOnly ? 'מחיקת איש ניסיון' : 'מחיקת ליד')}</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDeleteIds?.some(id => externalById.has(id)) ? 'מימושי קופון יוסרו מרשימת הניסיון ומהתזכורות. הרכישה והקופון שמומש יישמרו, והגישה ב־TradingView אינה מוסרת אוטומטית. רשומות רגילות שייבחרו יימחקו ללא אפשרות שחזור. למחוק' : 'פעולה זו אינה הפיכה. למחוק'}{' '}
              {(pendingDeleteIds?.length ?? 0) > 1 ? `${pendingDeleteIds?.length} לידים נבחרים` : 'את הליד'}?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ביטול</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => pendingDeleteIds && handleDeleteMany(pendingDeleteIds)}
            >
              מחיקה
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

import { useState } from 'react'
import type { FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { useCohortHomework } from '../../lib/useJourney'
import { Section, Field, FormActions, inputClass } from '../../components/BusinessFormControls'
import { SidePanel } from '../../components/page/SidePanel'
import { RowActions } from '../../components/page/RowActions'
import { Button } from '../../components/ui/button'
import { Alert, AlertDescription } from '../../components/ui/alert'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../../components/ui/alert-dialog'
import { toast } from '../../components/ui/toast'
import type { CourseEnrollment } from '../../types/people.types'
import type { CourseAssignment, SubmissionStatus } from '../../types/journey.types'

const formatDay = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('he-IL')

const statusOptions: { value: SubmissionStatus | ''; label: string }[] = [
  { value: '', label: 'טרם סומן' },
  { value: 'submitted', label: 'הוגש' },
  { value: 'late', label: 'הוגש באיחור' },
  { value: 'missing', label: 'לא הוגש' },
]

type Draft = { id?: string; title: string; due_on: string; notes: string }
const emptyDraft: Draft = { title: '', due_on: '', notes: '' }

/** שיעורי בית של מחזור: משימות, וסימון לכל משתתף. מרצה המחזור ומנהל יכולים לערוך */
export function CohortHomework({ cohortId, enrollments, nameOf, canEdit }: {
  cohortId: string
  enrollments: CourseEnrollment[]
  nameOf: (enrollment: CourseEnrollment) => string
  canEdit: boolean
}) {
  const { assignments, submissions, error, reload } = useCohortHomework(cohortId)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [pendingDelete, setPendingDelete] = useState<CourseAssignment | null>(null)
  const [busy, setBusy] = useState(false)
  const selected = assignments.find(a => a.id === selectedId) ?? null

  const mark = (assignmentId: string, enrollmentId: string) =>
    submissions.find(s => s.assignment_id === assignmentId && s.enrollment_id === enrollmentId)
  const submittedCount = (a: CourseAssignment) =>
    submissions.filter(s => s.assignment_id === a.id && s.status !== 'missing').length

  async function run(action: () => PromiseLike<{ error: { message: string } | null }>, ok?: string) {
    setBusy(true)
    const { error } = await action()
    setBusy(false)
    if (error) { toast.add({ title: 'השמירה נכשלה', description: error.message, type: 'error' }); return false }
    if (ok) toast.add({ title: ok, type: 'success' })
    await reload()
    return true
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!draft?.title.trim()) return
    const row = { title: draft.title.trim(), due_on: draft.due_on || null, notes: draft.notes.trim() || null }
    const ok = draft.id
      ? await run(() => supabase.from('course_assignments').update(row).eq('id', draft.id!), 'המשימה עודכנה')
      : await run(() => supabase.from('course_assignments').insert({ cohort_id: cohortId, ...row }), 'המשימה נוספה')
    if (ok) setDraft(null)
  }

  function setStatus(enrollmentId: string, value: SubmissionStatus | '') {
    if (!selected) return
    const existing = mark(selected.id, enrollmentId)
    if (!value) {
      void run(() => supabase.from('assignment_submissions').delete().eq('assignment_id', selected.id).eq('enrollment_id', enrollmentId))
      return
    }
    void run(() => supabase.from('assignment_submissions').upsert({ assignment_id: selected.id, enrollment_id: enrollmentId, status: value, note: existing?.note ?? null }))
  }

  function setNote(enrollmentId: string, note: string) {
    if (!selected) return
    const existing = mark(selected.id, enrollmentId)
    if (!existing || (existing.note ?? '') === note.trim()) return
    void run(() => supabase.from('assignment_submissions').update({ note: note.trim() || null }).eq('assignment_id', selected.id).eq('enrollment_id', enrollmentId))
  }

  return (
    <Section title={`שיעורי בית (${assignments.length})`}>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {!error && assignments.length === 0 && (
        <p className="text-sm text-muted-foreground">אין עדיין משימות. {canEdit ? 'הוסיפו משימה כדי לסמן מי הגיש.' : ''}</p>
      )}
      {assignments.length > 0 && (
        <ul className="divide-y divide-border rounded-md border border-border">
          {assignments.map(a => (
            <li key={a.id} className={`flex items-center justify-between gap-3 px-3 py-2 ${selectedId === a.id ? 'bg-accent' : ''}`}>
              <button type="button" className="min-w-0 flex-1 text-start" aria-pressed={selectedId === a.id} onClick={() => setSelectedId(selectedId === a.id ? null : a.id)}>
                <span className="block truncate font-medium">{a.title}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {a.due_on ? `להגשה עד ${formatDay(a.due_on)}` : 'בלי מועד הגשה'} · הגישו {submittedCount(a)} מתוך {enrollments.length}
                </span>
              </button>
              {canEdit && (
                <RowActions label={a.title} actions={[
                  { label: 'עריכה', onSelect: () => setDraft({ id: a.id, title: a.title, due_on: a.due_on ?? '', notes: a.notes ?? '' }) },
                  { label: 'מחיקה', destructive: true, onSelect: () => setPendingDelete(a) },
                ]} />
              )}
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <div className="flex flex-col gap-2 rounded-md border border-border p-3">
          <h4 className="text-sm font-semibold">{selected.title}</h4>
          {selected.notes && <p className="text-sm text-muted-foreground whitespace-pre-wrap">{selected.notes}</p>}
          {enrollments.length === 0 ? <p className="text-sm text-muted-foreground">אין משתתפים במחזור.</p> : (
            <ul className="divide-y divide-border">
              {enrollments.map(en => {
                const m = mark(selected.id, en.id)
                return (
                  <li key={en.id} className="grid grid-cols-1 items-center gap-2 py-2 sm:grid-cols-[1fr_10rem_1fr]">
                    <span className="font-medium">{nameOf(en)}</span>
                    <select aria-label={`סטטוס הגשה של ${nameOf(en)}`} className={inputClass} disabled={!canEdit || busy}
                      value={m?.status ?? ''} onChange={e => setStatus(en.id, e.target.value as SubmissionStatus | '')}>
                      {statusOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                    <input aria-label={`הערה על ההגשה של ${nameOf(en)}`} placeholder={m ? 'הערה (לא חובה)' : 'יש לבחור סטטוס כדי להוסיף הערה'}
                      className={inputClass} disabled={!canEdit || !m || busy} defaultValue={m?.note ?? ''} key={selected.id + en.id + (m?.note ?? '')}
                      onBlur={e => setNote(en.id, e.target.value)} />
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}

      {canEdit && (
        <div>
          <Button variant="outline" onClick={() => setDraft(emptyDraft)}><Plus />הוספת משימה</Button>
        </div>
      )}

      <SidePanel open={draft !== null} onClose={() => setDraft(null)} title={draft?.id ? 'עריכת משימה' : 'משימה חדשה'}
        footer={<FormActions><Button type="submit" form="assignment-form" disabled={busy || !draft?.title.trim()}>שמירה</Button><Button type="button" variant="outline" onClick={() => setDraft(null)}>ביטול</Button></FormActions>}>
        {draft && (
          <form id="assignment-form" onSubmit={save} className="flex flex-col gap-4">
            <Field label="שם המשימה" required>
              <input value={draft.title} maxLength={200} required onChange={e => setDraft({ ...draft, title: e.target.value })} className={inputClass} />
            </Field>
            <Field label="להגשה עד" hint="בלי מועד, המשימה נספרת מיד">
              <input type="date" value={draft.due_on} onChange={e => setDraft({ ...draft, due_on: e.target.value })} className={inputClass} />
            </Field>
            <Field label="פירוט">
              <textarea rows={4} value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} className={inputClass + ' h-auto py-2'} />
            </Field>
          </form>
        )}
      </SidePanel>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(next: boolean) => !next && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>למחוק את המשימה "{pendingDelete?.title}"?</AlertDialogTitle>
            <AlertDialogDescription>הסימונים של כל המשתתפים במשימה יימחקו. אי אפשר לשחזר.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ביטול</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => {
              const a = pendingDelete
              setPendingDelete(null)
              if (a) void run(() => supabase.from('course_assignments').delete().eq('id', a.id), 'המשימה נמחקה').then(ok => { if (ok && selectedId === a.id) setSelectedId(null) })
            }}>מחיקת המשימה</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Section>
  )
}

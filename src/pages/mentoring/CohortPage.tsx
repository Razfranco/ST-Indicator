import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../context/AuthContext'
import { useCohort } from '../../lib/useCourses'
import { useStudents } from '../../lib/useStudents'
import { useProfiles } from '../../lib/useProfiles'
import { courseTypeLabel } from '../../lib/personProfile'
import { Section, Field, inputClass } from '../../components/BusinessFormControls'
import { Card } from '../../components/ui/card'
import { Button } from '../../components/ui/button'
import { Alert, AlertDescription } from '../../components/ui/alert'
import { Skeleton } from '../../components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import { toast } from '../../components/ui/toast'
import { CohortHomework } from './CohortHomework'

function localNow() {
  const d = new Date(), pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`
}

export function CohortPage() {
  const { id = '' } = useParams()
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const { detail, loading, error, reload } = useCohort(id)
  const { students } = useStudents()
  const { profiles } = useProfiles()
  const lecturerName = (uid: string) => uid === profile?.id ? 'אני' : profiles.find(p => p.id === uid)?.email.split('@')[0] ?? 'מרצה'
  const canManageSessions = isAdmin || detail?.cohort.lecturer_user_id === profile?.id

  const [existingStudent, setExistingStudent] = useState('')
  const [newName, setNewName] = useState(''), [newPhone, setNewPhone] = useState('')
  const [sessionAt, setSessionAt] = useState(localNow()), [topic, setTopic] = useState('')
  const [busy, setBusy] = useState(false)

  const enrolledIds = useMemo(() => new Set(detail?.enrollments.map(e => e.student_id)), [detail])
  const present = useMemo(() => new Map(detail?.attendance.map(a => [a.session_id + ':' + a.enrollment_id, a.present])), [detail])

  async function run(action: () => PromiseLike<{ error: { message: string } | null }>, ok: string) {
    setBusy(true)
    const { error } = await action()
    setBusy(false)
    if (error) { toast.add({ title: 'הפעולה לא הושלמה', description: error.message, type: 'error' }); return false }
    toast.add({ title: ok, type: 'success' })
    await reload()
    return true
  }

  async function enroll(e: FormEvent) {
    e.preventDefault()
    let studentId = existingStudent
    if (!studentId) {
      if (!newName.trim()) return
      const { data, error } = await supabase.from('students').insert({ display_name: newName.trim(), phone: newPhone.trim() || null, status: 'active', notes: null, customer_id: null }).select('id').single()
      if (error) { toast.add({ title: 'יצירת התלמיד נכשלה', description: error.message, type: 'error' }); return }
      studentId = data.id
    }
    if (await run(() => supabase.from('course_enrollments').insert({ cohort_id: id, student_id: studentId }), 'המשתתף נוסף למחזור')) {
      setExistingStudent(''); setNewName(''); setNewPhone('')
    }
  }

  async function addSession(e: FormEvent) {
    e.preventDefault()
    if (!detail) return
    const lecturer = isAdmin ? detail.cohort.lecturer_user_id : profile!.id
    if (await run(() => supabase.from('course_sessions').insert({ cohort_id: id, starts_at: new Date(sessionAt).toISOString(), topic: topic.trim() || null, lecturer_user_id: lecturer }), 'המפגש נוסף')) setTopic('')
  }

  if (loading) return <Skeleton className="h-40 w-full rounded-xl" />
  if (error || !detail) return <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
  const { cohort, enrollments, sessions } = detail

  return (
    <div className="flex flex-col gap-5">
      <Link to="/mentoring/courses" className="w-fit text-sm text-muted-foreground hover:underline">← כל המחזורים</Link>
      <Card className="gap-1 p-5 shadow-sm">
        <span className="text-xs font-medium text-primary">קורס פרונטלי · {courseTypeLabel[cohort.course_type]}</span>
        <h2 className="font-heading text-2xl font-semibold">{cohort.name}</h2>
        <p className="text-sm text-muted-foreground">
          נפתח {new Date(cohort.starts_on).toLocaleDateString('he-IL')} · מרצה ומנטור: {lecturerName(cohort.lecturer_user_id)}{cohort.location ? ' · ' + cohort.location : ''}
        </p>
      </Card>

      <Section title={`משתתפים ונוכחות (${enrollments.length})`}>
        {enrollments.length === 0 ? <p className="text-sm text-muted-foreground">אין עדיין משתתפים.</p> : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted">
                <TableRow>
                  <TableHead>משתתף</TableHead>
                  {sessions.map(s => (
                    <TableHead key={s.id} className="text-center text-xs" title={s.topic ?? ''}>
                      {new Date(s.starts_at).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}
                    </TableHead>
                  ))}
                  <TableHead>נוכחות</TableHead>
                  {isAdmin && <TableHead />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {enrollments.map(en => {
                  const st = detail.students.get(en.student_id)
                  const attended = sessions.filter(s => present.get(s.id + ':' + en.id)).length
                  return (
                    <TableRow key={en.id}>
                      <TableCell className="font-medium">{st?.display_name ?? 'תלמיד של מנטור אחר'}</TableCell>
                      {sessions.map(s => {
                        const key = s.id + ':' + en.id
                        return (
                          <TableCell key={s.id} className="text-center">
                            <input type="checkbox" aria-label={`נוכחות ${st?.display_name ?? ''} ${s.topic ?? ''}`} className="h-4 w-4 accent-primary"
                              disabled={!canManageSessions || busy} checked={present.get(key) ?? false}
                              onChange={e => void run(() => supabase.from('session_attendance').upsert({ session_id: s.id, enrollment_id: en.id, present: e.target.checked }), 'הנוכחות נשמרה')} />
                          </TableCell>
                        )
                      })}
                      <TableCell className="text-muted-foreground">{sessions.length ? `${attended}/${sessions.length}` : '—'}</TableCell>
                      {isAdmin && (
                        <TableCell>
                          <Button variant="ghost" size="sm" disabled={busy} className="text-muted-foreground hover:text-destructive"
                            onClick={() => window.confirm('להסיר את המשתתף מהמחזור? הנוכחות שלו במחזור תימחק; תיק הליווי נשמר.') &&
                              void run(() => supabase.from('course_enrollments').delete().eq('id', en.id), 'המשתתף הוסר')}>הסרה</Button>
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
        {isAdmin && (
          <form onSubmit={enroll} className="grid grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-4">
            <Field label="תלמיד קיים">
              <select value={existingStudent} onChange={e => setExistingStudent(e.target.value)} className={inputClass}>
                <option value="">— או תלמיד חדש —</option>
                {students.filter(s => !enrolledIds.has(s.id)).map(s => <option key={s.id} value={s.id}>{s.display_name}</option>)}
              </select>
            </Field>
            <Field label="שם (תלמיד חדש)"><input disabled={!!existingStudent} value={newName} onChange={e => setNewName(e.target.value)} className={inputClass} /></Field>
            <Field label="טלפון (תלמיד חדש)"><input disabled={!!existingStudent} dir="ltr" value={newPhone} onChange={e => setNewPhone(e.target.value)} className={inputClass} /></Field>
            <div className="flex items-end"><Button type="submit" disabled={busy || (!existingStudent && !newName.trim())}>+ הוספת משתתף</Button></div>
            <p className="text-xs text-muted-foreground sm:col-span-4">משתתף בלי מנטור פעיל משויך אוטומטית למרצה. למשתתף שכבר יש לו מנטור — ההעברה נעשית בלשונית "שיוכי מנטורים".</p>
          </form>
        )}
      </Section>

      <CohortHomework cohortId={detail.cohort.id} enrollments={enrollments} canEdit={canManageSessions}
        nameOf={en => detail.students.get(en.student_id)?.display_name ?? 'תלמיד של מנטור אחר'} />

      <Section title={`מפגשים (${sessions.length})`}>
        <ul className="divide-y divide-border">
          {sessions.map(s => (
            <li key={s.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
              <span className="font-medium">{new Date(s.starts_at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })} · {s.topic || 'ללא נושא'}</span>
              <span className="text-muted-foreground">{lecturerName(s.lecturer_user_id)}</span>
            </li>
          ))}
          {!sessions.length && <li className="py-2 text-sm text-muted-foreground">אין עדיין מפגשים.</li>}
        </ul>
        {canManageSessions && (
          <form onSubmit={addSession} className="grid grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-3">
            <Field label="מועד" required><input type="datetime-local" required value={sessionAt} onChange={e => setSessionAt(e.target.value)} className={inputClass} /></Field>
            <Field label="נושא"><input value={topic} onChange={e => setTopic(e.target.value)} className={inputClass} /></Field>
            <div className="flex items-end"><Button type="submit" disabled={busy}>+ הוספת מפגש</Button></div>
          </form>
        )}
        <p className="text-xs text-muted-foreground">הקלטה וסיכום של מפגשי הקורס יתווספו אחרי העברת שרת העיבוד לפלטפורמה.</p>
      </Section>
    </div>
  )
}

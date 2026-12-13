import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { GraduationCap, Plus } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../context/AuthContext'
import { useCohorts } from '../../lib/useCourses'
import { useProfiles } from '../../lib/useProfiles'
import { courseTypeLabel } from '../../lib/personProfile'
import { Field, inputClass } from '../../components/BusinessFormControls'
import { PageHeader } from '../../components/page/PageHeader'
import { SidePanel } from '../../components/page/SidePanel'
import { Card } from '../../components/ui/card'
import { Button } from '../../components/ui/button'
import { Alert, AlertDescription } from '../../components/ui/alert'
import { Skeleton } from '../../components/ui/skeleton'
import { EmptyState } from '../../components/EmptyState'
import { toast } from '../../components/ui/toast'
import type { CourseType } from '../../types/people.types'

const today = () => new Date().toISOString().slice(0, 10)
/** שם המחזור נגזר אוטומטית מתאריך הפתיחה (העמודה בטבלה חובה) */
const cohortName = (startsOn: string) => 'מחזור ' + new Date(startsOn).toLocaleDateString('he-IL', { month: 'long', year: 'numeric' })

/** קורסים פרונטליים (סווינג / מסחר יומי) — למעקב לקוחות ומנטורים בלבד, בלי נתונים כספיים */
export function CoursesPage() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const { cohorts, counts, loading, error, reload } = useCohorts()
  const { profiles } = useProfiles()
  const mentors = useMemo(() => profiles.filter(p => p.mentor_access), [profiles])
  const lecturerName = (id: string) => id === profile?.id ? 'אני' : profiles.find(p => p.id === id)?.email.split('@')[0] ?? 'מרצה'

  const [form, setForm] = useState({ course_type: 'swing' as CourseType, starts_on: today(), location: '', lecturer_user_id: '' })
  const [saving, setSaving] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)

  async function create(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    const { error } = await supabase.from('course_cohorts').insert({ ...form, name: cohortName(form.starts_on), location: form.location.trim() || null, notes: null })
    setSaving(false)
    if (error) { toast.add({ title: 'יצירת המחזור נכשלה', description: error.message, type: 'error' }); return }
    toast.add({ title: 'המחזור נוצר', type: 'success' })
    setForm(f => ({ ...f, location: '' }))
    setCreateOpen(false)
    await reload()
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="קורסים פרונטליים"
        count={cohorts.length}
        description="המרצה של המחזור הוא המנטור האישי של המשתתפים בו. הקורסים הפרונטליים לא נכללים בתזרים."
        actions={isAdmin && <Button size="lg" onClick={() => setCreateOpen(true)}><Plus />מחזור חדש</Button>}
      />
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      <SidePanel
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="מחזור חדש"
        description="שם המחזור נקבע אוטומטית לפי חודש הפתיחה."
        footer={<>
          <Button type="submit" form="cohort-form" size="lg" disabled={saving}>{saving ? 'שומר…' : 'יצירת מחזור'}</Button>
          <Button type="button" variant="ghost" size="lg" onClick={() => setCreateOpen(false)}>ביטול</Button>
        </>}
      >
        <form id="cohort-form" onSubmit={create} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="קורס" required>
            <select value={form.course_type} onChange={e => setForm(f => ({ ...f, course_type: e.target.value as CourseType }))} className={inputClass}>
              <option value="swing">{courseTypeLabel.swing}</option>
              <option value="day_trading">{courseTypeLabel.day_trading}</option>
            </select>
          </Field>
          <Field label="תאריך פתיחה" required>
            <input type="date" required value={form.starts_on} onChange={e => setForm(f => ({ ...f, starts_on: e.target.value }))} className={inputClass} />
          </Field>
          <Field label="מרצה (מנטור)" required>
            <select required value={form.lecturer_user_id} onChange={e => setForm(f => ({ ...f, lecturer_user_id: e.target.value }))} className={inputClass}>
              <option value="">בחר/י מרצה</option>
              {mentors.map(m => <option key={m.id} value={m.id}>{m.email}</option>)}
            </select>
          </Field>
          <Field label="מיקום">
            <input value={form.location} onChange={e => setForm(f => ({ ...f, location: e.target.value }))} className={inputClass} />
          </Field>
          <p className="text-xs text-muted-foreground sm:col-span-2">שם המחזור: <span className="font-medium text-foreground">{cohortName(form.starts_on)}</span></p>
        </form>
      </SidePanel>

      {loading ? <Skeleton className="h-32 w-full rounded-xl" /> : cohorts.length === 0 ? (
        <EmptyState icon={GraduationCap} title="אין מחזורים להצגה" description={isAdmin ? 'כל מחזור מרכז את המשתתפים, המפגשים והנוכחות.' : 'מחזורים שבהם את/ה המרצה יופיעו כאן.'} action={isAdmin ? <Button onClick={() => setCreateOpen(true)}><Plus />מחזור ראשון</Button> : undefined} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cohorts.map(c => (
            <Link key={c.id} to={'/mentoring/courses/' + c.id}>
              <Card className="gap-1 p-4 shadow-xs transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
                <span className="text-xs font-medium text-primary">{courseTypeLabel[c.course_type]}</span>
                <span className="font-semibold">{c.name}</span>
                <span className="text-sm text-muted-foreground">
                  {new Date(c.starts_on).toLocaleDateString('he-IL')} · {lecturerName(c.lecturer_user_id)} · {counts[c.id] ?? 0} משתתפים
                </span>
                {c.location && <span className="text-xs text-muted-foreground">{c.location}</span>}
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

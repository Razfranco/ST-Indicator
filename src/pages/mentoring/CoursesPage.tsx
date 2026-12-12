import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { GraduationCap } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../context/AuthContext'
import { useCohorts } from '../../lib/useCourses'
import { useProfiles } from '../../lib/useProfiles'
import { courseTypeLabel } from '../../lib/personProfile'
import { Section, Field, inputClass } from '../../components/BusinessFormControls'
import { Card } from '../../components/ui/card'
import { Button } from '../../components/ui/button'
import { Alert, AlertDescription } from '../../components/ui/alert'
import { Skeleton } from '../../components/ui/skeleton'
import { EmptyState } from '../../components/EmptyState'
import { toast } from '../../components/ui/toast'
import type { CourseType } from '../../types/people.types'

const today = () => new Date().toISOString().slice(0, 10)

/** קורסים פרונטליים (סווינג / מסחר יומי) — למעקב לקוחות ומנטורים בלבד, בלי נתונים כספיים */
export function CoursesPage() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const { cohorts, counts, loading, error, reload } = useCohorts()
  const { profiles } = useProfiles()
  const mentors = useMemo(() => profiles.filter(p => p.mentor_access), [profiles])
  const lecturerName = (id: string) => id === profile?.id ? 'אני' : profiles.find(p => p.id === id)?.email.split('@')[0] ?? 'מרצה'

  const [form, setForm] = useState({ course_type: 'swing' as CourseType, name: '', starts_on: today(), location: '', lecturer_user_id: '' })
  const [saving, setSaving] = useState(false)

  async function create(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    const { error } = await supabase.from('course_cohorts').insert({ ...form, name: form.name.trim(), location: form.location.trim() || null, notes: null })
    setSaving(false)
    if (error) { toast.add({ title: 'יצירת המחזור נכשלה', description: error.message, type: 'error' }); return }
    toast.add({ title: 'המחזור נוצר', type: 'success' })
    setForm(f => ({ ...f, name: '', location: '' }))
    await reload()
  }

  return (
    <div className="flex flex-col gap-5">
      <h2 className="font-heading text-xl font-semibold">קורסים פרונטליים</h2>
      <p className="text-sm text-muted-foreground">המרצה של המחזור הוא המנטור האישי של המשתתפים בו. הקורסים הפרונטליים לא נכללים בתזרים.</p>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      {isAdmin && (
        <Section title="מחזור חדש">
          <form onSubmit={create} className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="קורס" required>
              <select value={form.course_type} onChange={e => setForm(f => ({ ...f, course_type: e.target.value as CourseType }))} className={inputClass}>
                <option value="swing">{courseTypeLabel.swing}</option>
                <option value="day_trading">{courseTypeLabel.day_trading}</option>
              </select>
            </Field>
            <Field label="שם המחזור" required hint="לדוגמה: מחזור 4 — ינואר 2027">
              <input required value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} className={inputClass} />
            </Field>
            <Field label="מרצה (מנטור)" required>
              <select required value={form.lecturer_user_id} onChange={e => setForm(f => ({ ...f, lecturer_user_id: e.target.value }))} className={inputClass}>
                <option value="">בחר/י מרצה</option>
                {mentors.map(m => <option key={m.id} value={m.id}>{m.email}</option>)}
              </select>
            </Field>
            <Field label="תאריך פתיחה" required>
              <input type="date" required value={form.starts_on} onChange={e => setForm(f => ({ ...f, starts_on: e.target.value }))} className={inputClass} />
            </Field>
            <Field label="מיקום">
              <input value={form.location} onChange={e => setForm(f => ({ ...f, location: e.target.value }))} className={inputClass} />
            </Field>
            <div className="flex items-end">
              <Button type="submit" disabled={saving}>{saving ? 'שומר…' : '+ יצירת מחזור'}</Button>
            </div>
          </form>
        </Section>
      )}

      {loading ? <Skeleton className="h-32 w-full rounded-xl" /> : cohorts.length === 0 ? (
        <EmptyState icon={GraduationCap} title="אין מחזורים להצגה" description={isAdmin ? 'אפשר ליצור מחזור בטופס למעלה.' : 'מחזורים שבהם את/ה המרצה יופיעו כאן.'} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cohorts.map(c => (
            <Link key={c.id} to={'/mentoring/courses/' + c.id}>
              <Card className="gap-1 p-4 shadow-sm transition hover:border-primary">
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

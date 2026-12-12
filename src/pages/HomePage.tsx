import type { ReactNode } from 'react'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CalendarClock, CircleAlert, Link2, Users } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { navAccessFor } from '../lib/navigation'
import { useBusinessAttention } from '../lib/useBusinessAttention'
import { useMentorshipMeetings } from '../lib/useMentorshipMeetings'
import { useStudents } from '../lib/useStudents'
import { getEffectiveStatus } from '../lib/businessStats'
import { Skeleton } from '../components/ui/skeleton'

function greeting(now = new Date()) {
  const h = now.getHours()
  if (h < 12) return 'בוקר טוב'
  if (h < 17) return 'צהריים טובים'
  if (h < 21) return 'ערב טוב'
  return 'לילה טוב'
}

function KpiTile({ label, value, hint, to, icon, tone = 'neutral', loading }: {
  label: string
  value: number
  hint?: string
  to: string
  icon: ReactNode
  tone?: 'neutral' | 'alert' | 'positive'
  loading?: boolean
}) {
  const toneClass = tone === 'alert' && value > 0 ? 'text-destructive' : tone === 'positive' ? 'text-primary' : 'text-foreground'
  return (
    <Link
      to={to}
      className="group flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-xs transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md focus-visible:outline-2 focus-visible:outline-primary"
    >
      <div className="flex items-center justify-between text-muted-foreground">
        <span className="text-xs font-medium tracking-wide">{label}</span>
        <span className="rounded-md bg-muted p-1.5 text-muted-foreground transition group-hover:bg-primary/10 group-hover:text-primary">{icon}</span>
      </div>
      {loading ? (
        <Skeleton className="h-8 w-16" />
      ) : (
        <span className={`font-heading text-3xl font-semibold tabular-nums ${toneClass}`}>{value}</span>
      )}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </Link>
  )
}

type Task = { key: string; label: string; detail: string; to: string; urgent: boolean }

function TaskList({ tasks, loading }: { tasks: Task[]; loading: boolean }) {
  return (
    <section className="rounded-xl border border-border bg-card shadow-xs">
      <header className="flex items-center justify-between border-b border-border px-4 py-3">
        <h3 className="text-sm font-semibold">לטיפול היום</h3>
        {!loading && <span className="text-xs text-muted-foreground">{tasks.length ? count(tasks.length, 'פריט אחד', 'פריטים') : ''}</span>}
      </header>
      {loading ? (
        <div className="flex flex-col gap-2 p-4">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-5 w-1/2" />
        </div>
      ) : tasks.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">אין משימות פתוחות. הכל מטופל ✓</p>
      ) : (
        <ul className="divide-y divide-border">
          {tasks.map((t) => (
            <li key={t.key}>
              <Link to={t.to} className="flex items-center gap-3 px-4 py-3 transition hover:bg-muted/60">
                <span className={`h-2 w-2 shrink-0 rounded-full ${t.urgent ? 'bg-destructive' : 'bg-gold'}`} />
                <span className="flex-1">
                  <span className="block text-sm font-medium">{t.label}</span>
                  <span className="block text-xs text-muted-foreground">{t.detail}</span>
                </span>
                <ArrowLeft className="h-4 w-4 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** מספר + שם עצם ביחיד/רבים */
const count = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`)

function names(list: { full_name?: string | null; source_name?: string | null }[]) {
  const shown = list.slice(0, 3).map((x) => x.full_name ?? x.source_name ?? '').filter(Boolean)
  return shown.join(' · ') + (list.length > 3 ? ` ועוד ${list.length - 3}` : '')
}

function useTodayMeetings(enabled: boolean) {
  const { meetings, loading } = useMentorshipMeetings()
  const { students } = useStudents()
  return useMemo(() => {
    if (!enabled) return { today: [], week: 0, loading: false, studentName: () => '' }
    const now = new Date()
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const end = new Date(start.getTime() + 86400000)
    const weekEnd = new Date(start.getTime() + 7 * 86400000)
    const live = meetings.filter((m) => m.status === 'scheduled' && !m.archived_at)
    const today = live
      .filter((m) => { const t = new Date(m.starts_at); return t >= start && t < end })
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    const week = live.filter((m) => { const t = new Date(m.starts_at); return t >= start && t < weekEnd }).length
    const byId = new Map(students.map((s) => [s.id, s.display_name]))
    return { today, week, loading, studentName: (id: string) => byId.get(id) ?? '' }
  }, [enabled, meetings, students, loading])
}

function BusinessHome({ meetingsToday, meetingsLoading, extraTasks }: { meetingsToday: number; meetingsLoading: boolean; extraTasks: Task[] }) {
  const a = useBusinessAttention()
  const activeCustomers = a.customers.filter((c) => getEffectiveStatus(c) === 'active').length
  const tasks: Task[] = [
    a.expiredCustomers.length > 0 && { key: 'expired', label: `${count(a.expiredCustomers.length, 'מנוי אחד פג', 'מנויים פגו')} וטרם הוסרה הגישה`, detail: names(a.expiredCustomers), to: '/business/customers', urgent: true },
    a.trialLeads.length > 0 && { key: 'trials', label: `${count(a.trialLeads.length, 'תקופת ניסיון אחת', 'תקופות ניסיון')} – מסתיימת או ממתינה לסימון`, detail: names(a.trialLeads), to: '/business/trials', urgent: true },
    a.followUpLeads.length > 0 && { key: 'followup', label: `${count(a.followUpLeads.length, 'ליד אחד', 'לידים')} לפולו-אפ`, detail: names(a.followUpLeads), to: '/business/leads', urgent: false },
    a.websiteAttention.length > 0 && { key: 'website', label: `${count(a.websiteAttention.length, 'מימוש ניסיון אחד', 'מימושי ניסיון')} מהאתר – דורש טיפול`, detail: 'צירוף לאינדיקטור / הודעה / הסרה', to: '/business/trials', urgent: false },
    a.expiringSoonCustomers.length > 0 && { key: 'expiring', label: `${count(a.expiringSoonCustomers.length, 'מנוי אחד', 'מנויים')} – מסתיים בקרוב`, detail: names(a.expiringSoonCustomers), to: '/business/customers', urgent: false },
    (a.autoLinks.length > 0 || a.personSuggestions.length > 0) && { key: 'links', label: `${count(a.autoLinks.length + a.personSuggestions.length, 'שיוך אחד', 'שיוכים')} לבדיקה`, detail: names(a.autoLinks), to: '/business/people/review', urgent: false },
    ...extraTasks,
  ].filter((t): t is Task => Boolean(t))
  const openCount = a.expiredCustomers.length + a.trialLeads.length + a.followUpLeads.length + a.websiteAttention.length

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="מנויי אינדיקטור פעילים" value={activeCustomers} to="/business/customers" icon={<Users className="h-4 w-4" />} tone="positive" loading={a.loading} />
        <KpiTile label="דורש טיפול" value={openCount} to="/business/leads" icon={<CircleAlert className="h-4 w-4" />} tone="alert" loading={a.loading} />
        <KpiTile label="שיוכים לבדיקה" value={a.autoLinks.length + a.personSuggestions.length} to="/business/people/review" icon={<Link2 className="h-4 w-4" />} hint={`${a.people.length} אנשים במערכת`} />
        <KpiTile label="פגישות היום" value={meetingsToday} to="/mentoring/meetings" icon={<CalendarClock className="h-4 w-4" />} loading={meetingsLoading} />
      </div>
      <TaskList tasks={tasks} loading={a.loading} />
    </>
  )
}

export function HomePage() {
  const { profile } = useAuth()
  const access = navAccessFor(profile)
  const m = useTodayMeetings(access.mentor)

  const dateLabel = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())

  const meetingTasks: Task[] = m.today.map((x) => ({
    key: x.id,
    label: `${new Date(x.starts_at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })} · ${m.studentName(x.student_id) || 'פגישת ליווי'}`,
    detail: x.topic || 'פגישת ליווי',
    to: `/mentoring/meetings/${x.id}/edit`,
    urgent: false,
  }))

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm text-muted-foreground">{dateLabel}</p>
        <h2 className="font-heading text-2xl font-semibold">{greeting()}</h2>
      </div>
      {access.business ? (
        <BusinessHome meetingsToday={m.today.length} meetingsLoading={m.loading} extraTasks={meetingTasks} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiTile label="פגישות היום" value={m.today.length} to="/mentoring/meetings" icon={<CalendarClock className="h-4 w-4" />} loading={m.loading} />
            <KpiTile label="פגישות ב-7 הימים הקרובים" value={m.week} to="/mentoring/meetings" icon={<CalendarClock className="h-4 w-4" />} loading={m.loading} />
          </div>
          <TaskList tasks={meetingTasks} loading={m.loading} />
        </>
      )}
    </div>
  )
}

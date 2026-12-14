import { lazy, Suspense } from 'react'
import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AdminRoute } from './components/AdminRoute'
import { PerformanceRoute } from './components/PerformanceRoute'
import { BusinessRoute } from './components/BusinessRoute'
import { MentoringRoute } from './components/MentoringRoute'
import { Layout, ListIcon, PlusIcon, ChartIcon, DocIcon, AdminIcon } from './components/Layout'
import type { NavItem } from './components/Layout'
import { BusinessLayout } from './components/BusinessLayout'
import { MentoringLayout } from './components/MentoringLayout'
import { Toaster } from './components/ui/toast'
import { AppShell } from './components/shell/AppShell'
import { Skeleton } from './components/ui/skeleton'
import { navAccessFor } from './lib/navigation'
import { LoginPage } from './pages/LoginPage'
import { PlatformSelectPage } from './pages/PlatformSelectPage'
import { TradeListPage } from './pages/TradeListPage'
import { TradeFormPage } from './pages/TradeFormPage'

const NotificationSettingsPage = lazy(() => import('./pages/mentoring/NotificationSettingsPage').then(m => ({ default: m.NotificationSettingsPage })))
const StudentProfilesPage = lazy(() => import('./pages/mentoring/StudentProfilesPage').then(m => ({ default: m.StudentProfilesPage })))

const AiSettingsPage = lazy(() => import('./pages/mentoring/AiSettingsPage').then(m => ({ default: m.AiSettingsPage })))

const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const ReportPage = lazy(() => import('./pages/ReportPage').then((m) => ({ default: m.ReportPage })))
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })))
const CustomerCardsPage = lazy(() =>
  import('./pages/business/CustomerCardsPage').then((m) => ({ default: m.CustomerCardsPage })),
)
const CustomersPage = lazy(() =>
  import('./pages/business/CustomersPage').then((m) => ({ default: m.CustomersPage })),
)
const CustomerFormPage = lazy(() =>
  import('./pages/business/CustomerFormPage').then((m) => ({ default: m.CustomerFormPage })),
)
const WebsiteCoursesPage = lazy(() => import('./pages/business/WebsiteCoursesPage').then(m=>({default:m.WebsiteCoursesPage})))
const PeoplePage = lazy(() => import('./pages/business/PeoplePage').then(m => ({ default: m.PeoplePage })))
const PersonPage = lazy(() => import('./pages/business/PersonPage').then(m => ({ default: m.PersonPage })))
const LinkReviewPage = lazy(() => import('./pages/business/LinkReviewPage').then(m => ({ default: m.LinkReviewPage })))
const CoursesPage = lazy(() => import('./pages/mentoring/CoursesPage').then(m => ({ default: m.CoursesPage })))
const CohortPage = lazy(() => import('./pages/mentoring/CohortPage').then(m => ({ default: m.CohortPage })))
const TrialsPage = lazy(() => import('./pages/business/TrialsPage').then(m=>({default:m.TrialsPage})))
const LeadsPage = lazy(() => import('./pages/business/LeadsPage').then((m) => ({ default: m.LeadsPage })))
const ExpensesPage = lazy(() =>
  import('./pages/business/ExpensesPage').then((m) => ({ default: m.ExpensesPage })),
)
const CashflowPage = lazy(() =>
  import('./pages/business/CashflowPage').then((m) => ({ default: m.CashflowPage })),
)
const TreasuryPage = lazy(() =>
  import('./pages/business/TreasuryPage').then((m) => ({ default: m.TreasuryPage })),
)
const MeetingsPage = lazy(() =>
  import('./pages/mentoring/MeetingsPage').then((m) => ({ default: m.MeetingsPage })),
)
const MeetingFormPage = lazy(() =>
  import('./pages/mentoring/MeetingFormPage').then((m) => ({ default: m.MeetingFormPage })),
)
const MentoringStudentsPage = lazy(() =>
  import('./pages/mentoring/StudentsPage').then((m) => ({ default: m.StudentsPage })),
)
const AssignmentsPage = lazy(() =>
  import('./pages/mentoring/AssignmentsPage').then((m) => ({ default: m.AssignmentsPage })),
)
const HomePage = lazy(() => import('./pages/HomePage').then((m) => ({ default: m.HomePage })))
const RecordingsPage = lazy(() => import('./pages/RecordingsPage').then(m => ({ default: m.RecordingsPage })))
const BusinessMeetingsPage = lazy(() => import('./pages/business/BusinessMeetingsPage').then(m => ({ default: m.BusinessMeetingsPage })))
const CoverageReportPage = lazy(() =>
  import('./pages/mentoring/CoverageReportPage').then((m) => ({ default: m.CoverageReportPage })),
)

function PageFallback() {
  return (
    <div className="flex flex-col gap-4 py-2" aria-busy="true" aria-label="טוען">
      <Skeleton className="h-7 w-48" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  )
}

/** הגדרות: במעטפת ה-ERP למי שיש גישה עסקית/מנטורינג, אחרת ב-Layout של הביצועים */
function SettingsShell({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const a = navAccessFor(profile)
  if (a.business || a.mentor) return <AppShell>{children}</AppShell>
  return <Layout navItems={[]}>{children}</Layout>
}

function HomeRoute() {
  const { profile } = useAuth()
  const a = navAccessFor(profile)
  if (!a.business && !a.mentor) return <Navigate to="/" replace />
  return (
    <AppShell>
      <Suspense fallback={<PageFallback />}>
        <HomePage />
      </Suspense>
    </AppShell>
  )
}

function RecordingsRoute() {
  const { profile, user } = useAuth()
  const access = navAccessFor(profile)
  if (!user || (!access.business && !access.mentor)) return <Navigate to="/" replace />
  return <AppShell><Suspense fallback={<PageFallback />}>
    <RecordingsPage key={user.id} userId={user.id} access={access} />
  </Suspense></AppShell>
}

const performanceBaseNavItems: NavItem[] = [
  { to: '/performance', label: 'עסקאות', icon: ListIcon },
  { to: '/performance/new', label: 'הזנה', icon: PlusIcon },
  { to: '/performance/dashboard', label: 'דשבורד', icon: ChartIcon },
  { to: '/performance/report', label: 'דוח תקופתי', icon: DocIcon },
]

/** Layout של פלטפורמת הביצועים, עם טאב "ניהול" נוסף למנהלים בלבד */
function PerformanceLayout({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const navItems: NavItem[] = [
    ...performanceBaseNavItems,
    ...(profile?.role === 'admin' ? [{ to: '/performance/admin', label: 'ניהול', icon: AdminIcon }] : []),
  ]
  return <Layout navItems={navItems}>{children}</Layout>
}

/** מלביש עמוד ביצועים בהגנות הגישה (מאושר בפועל, לא רק גישה כלשהי לאפליקציה) ו-Layout של פלטפורמת הביצועים */
function performancePage(element: ReactNode) {
  return (
    <ProtectedRoute>
      <PerformanceRoute>
        <PerformanceLayout>{element}</PerformanceLayout>
      </PerformanceRoute>
    </ProtectedRoute>
  )
}

/** מלביש עמוד עסקי בהגנות הגישה (מאושר + business_access), Layout הראשי, וטאבי המודול העסקי */
function businessPage(element: ReactNode) {
  return (
    <ProtectedRoute>
      <BusinessRoute>
        <AppShell>
          <Suspense fallback={<PageFallback />}>
            <BusinessLayout>{element}</BusinessLayout>
          </Suspense>
        </AppShell>
      </BusinessRoute>
    </ProtectedRoute>
  )
}

/** מלביש עמוד מנטורינג בהגנות הגישה (מאושר + mentor_access/admin), Layout הראשי, וטאבי המודול */
function mentoringPage(element: ReactNode) {
  return (
    <ProtectedRoute>
      <MentoringRoute>
        <AppShell>
          <Suspense fallback={<PageFallback />}>
            <MentoringLayout>{element}</MentoringLayout>
          </Suspense>
        </AppShell>
      </MentoringRoute>
    </ProtectedRoute>
  )
}

function App() {
  return (
    <AuthProvider>
      <Toaster />
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <PlatformSelectPage />
              </ProtectedRoute>
            }
          />
          <Route path="/settings" element={<ProtectedRoute><SettingsShell><Suspense fallback={<PageFallback />}><h2 className="mb-4 text-2xl font-semibold">הגדרות</h2><NotificationSettingsPage /></Suspense></SettingsShell></ProtectedRoute>} />
          <Route path="/home" element={<ProtectedRoute><HomeRoute /></ProtectedRoute>} />
          <Route path="/recordings" element={<ProtectedRoute><RecordingsRoute /></ProtectedRoute>} />
          <Route path="/performance" element={performancePage(<TradeListPage />)} />
          <Route path="/performance/new" element={performancePage(<TradeFormPage />)} />
          <Route path="/performance/edit/:id" element={performancePage(<TradeFormPage />)} />
          <Route
            path="/performance/dashboard"
            element={performancePage(
              <Suspense fallback={<PageFallback />}>
                <DashboardPage />
              </Suspense>,
            )}
          />
          <Route
            path="/performance/report"
            element={performancePage(
              <Suspense fallback={<PageFallback />}>
                <ReportPage />
              </Suspense>,
            )}
          />
          <Route
            path="/performance/admin"
            element={
              <ProtectedRoute>
                <AdminRoute>
                  <PerformanceLayout>
                    <Suspense fallback={<PageFallback />}>
                      <AdminPage />
                    </Suspense>
                  </PerformanceLayout>
                </AdminRoute>
              </ProtectedRoute>
            }
          />
          <Route path="/business" element={<Navigate to="/business/customers" replace />} />
          <Route path="/business/meetings" element={businessPage(<BusinessMeetingsPage />)} />
          <Route path="/business/meetings/:id" element={businessPage(<BusinessMeetingsPage />)} />
          <Route path="/business/notifications" element={<ProtectedRoute><Navigate to="/settings" replace /></ProtectedRoute>} />
          <Route path="/business/people" element={businessPage(<PeoplePage />)} />
          <Route path="/business/people/review" element={businessPage(<LinkReviewPage />)} />
          <Route path="/business/people/:id" element={businessPage(<PersonPage />)} />
          <Route path="/business/customers/cards" element={businessPage(<CustomerCardsPage />)} />
          <Route path="/business/customers" element={businessPage(<CustomersPage />)} />
          <Route path="/business/customers/new" element={businessPage(<CustomerFormPage />)} />
          <Route path="/business/customers/:id/edit" element={businessPage(<CustomerFormPage />)} />
          <Route path="/business/courses" element={businessPage(<WebsiteCoursesPage/>)} />
          <Route path="/business/courses/:id" element={businessPage(<WebsiteCoursesPage/>)} />
          <Route path="/business/orders/:id" element={businessPage(<WebsiteCoursesPage orderDetails/>)} />
          <Route path="/business/trial-coupons" element={businessPage(<WebsiteCoursesPage coupons/>)} />
          <Route path="/business/trials" element={businessPage(<TrialsPage/>)} />
          <Route path="/business/leads" element={businessPage(<LeadsPage />)} />
          <Route path="/business/expenses" element={businessPage(<ExpensesPage />)} />
          <Route path="/business/cashflow" element={businessPage(<CashflowPage />)} />
          <Route path="/business/treasury" element={businessPage(<TreasuryPage />)} />
          <Route path="/mentoring" element={<Navigate to="/mentoring/meetings" replace />} />
          <Route path="/mentoring/notifications" element={<ProtectedRoute><Navigate to="/settings" replace /></ProtectedRoute>} />
          <Route path="/mentoring/profiles" element={mentoringPage(<StudentProfilesPage />)} />
          <Route path="/mentoring/ai-settings" element={mentoringPage(<AiSettingsPage />)} />
          <Route path="/mentoring/meetings" element={mentoringPage(<MeetingsPage />)} />
          <Route path="/mentoring/meetings/new" element={mentoringPage(<MeetingFormPage />)} />
          <Route path="/mentoring/meetings/:id/edit" element={mentoringPage(<MeetingFormPage />)} />
          <Route path="/mentoring/students" element={mentoringPage(<MentoringStudentsPage />)} />
          <Route path="/mentoring/courses" element={mentoringPage(<CoursesPage />)} />
          <Route path="/mentoring/courses/:id" element={mentoringPage(<CohortPage />)} />
          <Route
            path="/mentoring/assignments"
            element={
              <ProtectedRoute>
                <MentoringRoute>
                  <AdminRoute>
                    <AppShell>
                      <Suspense fallback={<PageFallback />}>
                        <MentoringLayout>
                          <AssignmentsPage />
                        </MentoringLayout>
                      </Suspense>
                    </AppShell>
                  </AdminRoute>
                </MentoringRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/mentoring/coverage"
            element={
              <ProtectedRoute>
                <MentoringRoute>
                  <AppShell>
                    <Suspense fallback={<PageFallback />}>
                      <MentoringLayout>
                        <CoverageReportPage />
                      </MentoringLayout>
                    </Suspense>
                  </AppShell>
                </MentoringRoute>
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App

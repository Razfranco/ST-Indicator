/** מודל הניווט של מעטפת ה-ERP — טהור (בלי React) כדי שיהיה בדיק */

export type NavAccess = { business: boolean; mentor: boolean; admin: boolean; performance: boolean }

export type NavIconKey =
  | 'home' | 'recordings' | 'people' | 'leads' | 'trials' | 'review'
  | 'indicator' | 'course' | 'coupon' | 'expenses' | 'cashflow' | 'treasury'
  | 'meetings' | 'students' | 'cohorts' | 'profiles' | 'coverage' | 'assignments' | 'ai'

export type NavItem = { to: string; label: string; icon: NavIconKey; mobile?: boolean }
export type NavGroup = { id: 'home' | 'customers' | 'finance' | 'academy'; label: string; items: NavItem[] }

export function navAccessFor(profile: { role?: string | null; approved?: boolean | null; business_access?: boolean | null; mentor_access?: boolean | null } | null): NavAccess {
  const admin = profile?.role === 'admin'
  return {
    admin,
    business: Boolean(profile?.business_access),
    mentor: Boolean(profile?.mentor_access) || admin,
    performance: Boolean(profile?.approved) || admin,
  }
}

export function workspaceNav(a: NavAccess): NavGroup[] {
  const groups: NavGroup[] = []
  if (a.business || a.mentor) {
    groups.push({ id: 'home', label: 'בית', items: [
      { to: '/home', label: 'מסך הבית', icon: 'home', mobile: true },
      { to: '/recordings', label: 'הקלטות', icon: 'recordings', mobile: true },
    ] })
  }
  if (a.business) {
    groups.push({
      id: 'customers',
      label: 'לקוחות',
      items: [
        { to: '/business/customers/cards', label: 'כרטיסי לקוח', icon: 'people' },
        { to: '/business/people', label: 'אנשים', icon: 'people', mobile: true },
        { to: '/business/people/review', label: 'שיוכים לבדיקה', icon: 'review' },
        { to: '/business/leads', label: 'לידים', icon: 'leads', mobile: true },
        { to: '/business/trials', label: 'תקופת ניסיון', icon: 'trials' },
      ],
    })
    groups.push({
      id: 'finance',
      label: 'ניהול העסק',
      items: [
        { to: '/business/meetings', label: 'פגישות עסקיות', icon: 'meetings' },
        { to: '/business/customers', label: 'מנויי אינדיקטור', icon: 'indicator' },
        { to: '/business/courses', label: 'מנויי קורס דיגיטלי', icon: 'course' },
        { to: '/business/trial-coupons', label: 'קופוני ניסיון', icon: 'coupon' },
        { to: '/business/expenses', label: 'הוצאות', icon: 'expenses' },
        { to: '/business/cashflow', label: 'תזרים', icon: 'cashflow', mobile: true },
        { to: '/business/treasury', label: 'קופה', icon: 'treasury' },
      ],
    })
  }
  if (a.mentor) {
    groups.push({
      id: 'academy',
      label: 'אקדמיה',
      items: [
        { to: '/mentoring/meetings', label: 'פגישות', icon: 'meetings', mobile: true },
        { to: '/mentoring/students', label: 'תלמידים', icon: 'students', mobile: !a.business },
        { to: '/mentoring/courses', label: 'קורסים פרונטליים', icon: 'cohorts', mobile: !a.business },
        { to: '/mentoring/profiles', label: 'פרופילי ליווי וארכיון', icon: 'profiles' },
        { to: '/mentoring/coverage', label: 'בקרת ליווי', icon: 'coverage' },
        ...(a.admin
          ? [
              { to: '/mentoring/assignments', label: 'שיוכי מנטורים', icon: 'assignments' as const },
              { to: '/mentoring/ai-settings', label: 'הנחיות סיכום', icon: 'ai' as const },
            ]
          : []),
      ],
    })
  }
  return groups
}

/** הפריט שהנתיב שייך אליו — ההתאמה הארוכה ביותר לפי תחילית */
export function findNavItem(groups: NavGroup[], pathname: string): { group: NavGroup; item: NavItem } | null {
  let best: { group: NavGroup; item: NavItem } | null = null
  for (const group of groups) {
    for (const item of group.items) {
      const hit = pathname === item.to || pathname.startsWith(item.to + '/')
      if (hit && (!best || item.to.length > best.item.to.length)) best = { group, item }
    }
  }
  return best
}

/** עמודי טופס נשארים צרים גם במסך רחב */
export function isNarrowRoute(pathname: string): boolean {
  return /\/(new|edit)$/.test(pathname)
}

/** לאן לשלוח משתמש שנכנס ל-"/" */
export function homePathFor(a: NavAccess): string | null {
  if (a.business || a.mentor) return '/home'
  if (a.performance) return '/performance'
  return null
}

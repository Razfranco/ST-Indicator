import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { ChartLine, ChevronLeft, LogOut, Menu, Monitor, Moon, MoreHorizontal, PanelRightClose, PanelRightOpen, Search, Settings, Sun, X } from 'lucide-react'
import { useTheme } from '../../lib/theme'
import type { ThemePref } from '../../lib/theme'
import { useAuth } from '../../context/AuthContext'
import { findNavItem, isNarrowRoute, navAccessFor, workspaceNav } from '../../lib/navigation'
import type { NavGroup } from '../../lib/navigation'
import { NotificationsBell } from '../NotificationsBell'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import { CommandPalette } from './CommandPalette'
import { navIcons } from './navIcons'

function Brand({ compact }: { compact?: boolean }) {
  return (
    <Link to="/home" className="flex items-center gap-2.5 rounded-md px-2 focus-visible:outline-2 focus-visible:outline-sidebar-ring" aria-label="ST Indicator — מסך הבית">
      <span className="h-8 w-8 shrink-0 overflow-hidden rounded-md bg-white p-1">
        <img src="/icons/icon-512.png" alt="" className="h-full w-full object-contain" />
      </span>
      {!compact && (
        <span className="flex flex-col leading-tight">
          <span className="text-[15px] font-semibold text-white" dir="ltr">ST Indicator</span>
          <span className="text-xs text-shell-muted">מערכת ניהול</span>
        </span>
      )}
    </Link>
  )
}

function SidebarNav({ groups, onNavigate, compact }: { groups: NavGroup[]; onNavigate?: () => void; compact?: boolean }) {
  const { pathname } = useLocation()
  const current = findNavItem(groups, pathname)
  return (
    <nav className="flex flex-col gap-4" aria-label="ניווט ראשי">
      {groups.map((g) => (
        <div key={g.id} className="flex flex-col gap-0.5">
          {g.id !== 'home' && (compact
            ? <span className="mx-3 mb-1 h-px bg-sidebar-border" aria-hidden />
            : <span className="px-3 pb-1 text-xs font-medium text-shell-muted">{g.label}</span>)}
          {g.items.map((item) => {
            const Icon = navIcons[item.icon]
            const active = current?.item.to === item.to
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                aria-label={compact ? item.label : undefined}
                title={compact ? item.label : undefined}
                className={`relative flex items-center gap-3 rounded-md px-3 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-sidebar-ring pointer-coarse:py-3 ${compact ? 'justify-center' : ''} ${
                  active ? 'bg-shell-accent font-medium text-white' : 'text-shell-foreground hover:bg-white/5 hover:text-white'
                }`}
              >
                {active && <span className="absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-sidebar-ring" />}
                <Icon className="h-4 w-4 shrink-0" />
                {!compact && <span className="truncate">{item.label}</span>}
              </NavLink>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

function subPageLabel(pathname: string, base: string): string | null {
  if (pathname === base) return null
  if (pathname.endsWith('/new')) return 'חדש'
  if (pathname.endsWith('/edit')) return 'עריכה'
  return 'פרטים'
}

const themeOptions: { value: ThemePref; label: string; icon: ReactNode }[] = [
  { value: 'light', label: 'בהיר', icon: <Sun className="h-4 w-4" /> },
  { value: 'dark', label: 'כהה', icon: <Moon className="h-4 w-4" /> },
  { value: 'system', label: 'לפי המכשיר', icon: <Monitor className="h-4 w-4" /> },
]

function UserMenu({ performance }: { performance: boolean }) {
  const { user, signOut } = useAuth()
  const [theme, setTheme] = useTheme()
  const navigate = useNavigate()
  const initial = (user?.email ?? '?').charAt(0).toUpperCase()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="תפריט משתמש" className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:h-11 pointer-coarse:w-11">
        {initial}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate font-normal text-muted-foreground" dir="ltr">{user?.email}</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => navigate('/settings')}><Settings className="h-4 w-4" />הגדרות והתראות</DropdownMenuItem>
        {performance && <DropdownMenuItem onClick={() => navigate('/performance')}><ChartLine className="h-4 w-4" />דשבורד ביצועים</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>מראה</DropdownMenuLabel>
          {themeOptions.map((o) => (
            <DropdownMenuItem key={o.value} onClick={() => setTheme(o.value)} aria-checked={theme === o.value} role="menuitemradio">
              {o.icon}{o.label}{theme === o.value && <span className="ms-auto text-xs text-primary">✓</span>}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void signOut()}><LogOut className="h-4 w-4" />יציאה</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const { pathname } = useLocation()
  const access = navAccessFor(profile)
  const groups = workspaceNav(access)
  const current = findNavItem(groups, pathname)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('st.sidebar') === 'collapsed'
    } catch {
      return false
    }
  })
  function toggleCollapsed() {
    const next = !collapsed
    setCollapsed(next)
    try {
      localStorage.setItem('st.sidebar', next ? 'collapsed' : 'expanded')
    } catch {
      // אחסון חסום: המצב יישמר רק עד רענון
    }
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => setDrawerOpen(false), [pathname])

  const mobileItems = groups.flatMap((g) => g.items).filter((i) => i.mobile).slice(0, 5)
  const sub = current ? subPageLabel(pathname, current.item.to) : null
  const narrow = isNarrowRoute(pathname)

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* תפריט צד — מחשב */}
      <aside className={`fixed inset-y-0 start-0 z-30 hidden flex-col gap-6 bg-shell py-5 transition-[width] duration-200 lg:flex ${collapsed ? 'w-16 px-2' : 'w-60 px-3'}`}>
        <Brand compact={collapsed} />
        <div className="-mx-1 flex-1 overflow-y-auto px-1">
          <SidebarNav groups={groups} compact={collapsed} />
        </div>
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? 'הרחבת התפריט' : 'כיווץ התפריט'}
          title={collapsed ? 'הרחבת התפריט' : 'כיווץ התפריט'}
          className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm text-shell-muted transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-sidebar-ring ${collapsed ? 'justify-center' : ''}`}
        >
          {collapsed ? <PanelRightOpen className="h-4 w-4" /> : <PanelRightClose className="h-4 w-4" />}
          {!collapsed && <span>כיווץ התפריט</span>}
        </button>
      </aside>

      {/* מגירה — טלפון/טאבלט */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="תפריט">
          <button type="button" aria-label="סגירת התפריט" className="absolute inset-0 bg-foreground/40 animate-in fade-in-0" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 start-0 flex w-72 max-w-[85vw] flex-col gap-6 bg-shell px-3 pb-6 pt-[max(1.25rem,env(safe-area-inset-top))] shadow-xl animate-in slide-in-from-right duration-200">
            <div className="flex items-center justify-between">
              <Brand />
              <button type="button" onClick={() => setDrawerOpen(false)} aria-label="סגירת התפריט" className="rounded-md p-2.5 text-shell-foreground hover:bg-white/10"><X className="h-5 w-5" /></button>
            </div>
            <div className="flex-1 overflow-y-auto"><SidebarNav groups={groups} onNavigate={() => setDrawerOpen(false)} /></div>
          </div>
        </div>
      )}

      <div className={`flex min-h-screen flex-col transition-[padding] duration-200 ${collapsed ? 'lg:ps-16' : 'lg:ps-60'}`}>
        {/* פס עליון */}
        <header className="sticky top-0 z-20 border-b border-border bg-card pt-[env(safe-area-inset-top)]">
          <div className="flex h-14 items-center gap-3 px-4 lg:px-8">
            <button type="button" onClick={() => setDrawerOpen(true)} aria-label="פתיחת התפריט" className="-ms-2 rounded-md p-2.5 text-muted-foreground hover:bg-muted lg:hidden">
              <Menu className="h-5 w-5" />
            </button>
            <nav aria-label="מיקום" className="flex min-w-0 items-center gap-1.5 text-sm">
              {current && current.group.id !== 'home' && (
                <>
                  <span className="hidden text-muted-foreground sm:inline">{current.group.label}</span>
                  <ChevronLeft className="hidden h-3.5 w-3.5 text-muted-foreground/60 sm:inline" />
                </>
              )}
              {current && (sub ? (
                <Link to={current.item.to} className="truncate text-muted-foreground hover:text-foreground">{current.item.label}</Link>
              ) : (
                <span className="truncate font-medium">{current.item.label}</span>
              ))}
              {sub && (
                <>
                  <ChevronLeft className="h-3.5 w-3.5 text-muted-foreground/60" />
                  <span className="font-medium">{sub}</span>
                </>
              )}
            </nav>
            <div className="ms-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label={access.business ? 'חיפוש אדם או עמוד' : 'חיפוש עמוד'}
                className="flex h-9 items-center gap-2 rounded-md border border-input/50 bg-background px-3 text-sm text-muted-foreground transition-colors hover:border-input hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:h-11 md:w-64"
              >
                <Search className="h-4 w-4" />
                <span className="hidden md:inline">{access.business ? 'חיפוש אדם או עמוד' : 'חיפוש עמוד'}</span>
                <kbd className="ms-auto hidden rounded-sm border border-border bg-card px-1.5 text-[11px] md:inline" dir="ltr">⌘K</kbd>
              </button>
              <NotificationsBell />
              <UserMenu performance={access.performance} />
            </div>
          </div>
        </header>

        <main className={`mx-auto w-full flex-1 px-4 pb-28 pt-6 lg:px-8 lg:pb-10 ${narrow ? 'max-w-3xl' : 'max-w-7xl'}`}>
          <div key={current?.item.to ?? pathname} className="animate-in fade-in-0 duration-150 motion-reduce:animate-none">
            {children}
          </div>
        </main>
      </div>

      {/* פס תחתון — טלפון */}
      <nav aria-label="קיצורים" className="fixed inset-x-0 bottom-0 z-20 flex border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
        {mobileItems.map((item) => {
          const Icon = navIcons[item.icon]
          const active = current?.item.to === item.to
          return (
            <NavLink key={item.to} to={item.to} aria-current={active ? 'page' : undefined} className={`flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-xs font-medium ${active ? 'text-primary' : 'text-muted-foreground'}`}>
              <Icon className="h-5 w-5" />
              <span className="max-w-full truncate px-1">{item.label}</span>
            </NavLink>
          )
        })}
        <button type="button" onClick={() => setDrawerOpen(true)} className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-xs font-medium text-muted-foreground">
          <MoreHorizontal className="h-5 w-5" />
          <span>עוד</span>
        </button>
      </nav>

      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} groups={groups} searchPeople={access.business} />
    </div>
  )
}

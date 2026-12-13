import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { ChartLine, ChevronLeft, LogOut, Menu, MoreHorizontal, Search, Settings, X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { findNavItem, isNarrowRoute, navAccessFor, workspaceNav } from '../../lib/navigation'
import type { NavGroup } from '../../lib/navigation'
import { NotificationsBell } from '../NotificationsBell'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import { CommandPalette } from './CommandPalette'
import { navIcons } from './navIcons'

function Brand() {
  return (
    <Link to="/home" className="flex items-center gap-2.5 px-2">
      <span className="h-8 w-8 shrink-0 overflow-hidden rounded-lg bg-white p-1">
        <img src="/icons/icon-512.png" alt="" className="h-full w-full object-contain" />
      </span>
      <span className="flex flex-col leading-tight">
        <span className="font-heading text-[15px] font-semibold text-white" dir="ltr">ST Indicator</span>
        <span className="text-[11px] text-white/55">מערכת ניהול</span>
      </span>
    </Link>
  )
}

function SidebarNav({ groups, onNavigate }: { groups: NavGroup[]; onNavigate?: () => void }) {
  const { pathname } = useLocation()
  const current = findNavItem(groups, pathname)
  return (
    <nav className="flex flex-col gap-5" aria-label="ניווט ראשי">
      {groups.map((g) => (
        <div key={g.id} className="flex flex-col gap-0.5">
          {g.id !== 'home' && <span className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-white/40">{g.label}</span>}
          {g.items.map((item) => {
            const Icon = navIcons[item.icon]
            const active = current?.item.to === item.to
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={`relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                  active ? 'bg-white/10 font-medium text-white' : 'text-white/70 hover:bg-white/5 hover:text-white'
                }`}
              >
                {active && <span className="absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-gold" />}
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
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

function UserMenu({ performance }: { performance: boolean }) {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const initial = (user?.email ?? '?').charAt(0).toUpperCase()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="תפריט משתמש" className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground transition hover:opacity-90">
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
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 flex-col gap-6 bg-shell px-3 py-5 lg:flex">
        <Brand />
        <div className="-mx-1 flex-1 overflow-y-auto px-1">
          <SidebarNav groups={groups} />
        </div>
      </aside>

      {/* מגירה — טלפון/טאבלט */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="תפריט">
          <button type="button" aria-label="סגירת תפריט" className="absolute inset-0 bg-black/40 animate-in fade-in-0" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 start-0 flex w-72 max-w-[85vw] flex-col gap-6 bg-shell px-3 pb-6 pt-[max(1.25rem,env(safe-area-inset-top))] shadow-xl animate-in slide-in-from-right duration-200">
            <div className="flex items-center justify-between">
              <Brand />
              <button type="button" onClick={() => setDrawerOpen(false)} aria-label="סגירה" className="rounded-lg p-2 text-white/70 hover:bg-white/10"><X className="h-5 w-5" /></button>
            </div>
            <div className="flex-1 overflow-y-auto"><SidebarNav groups={groups} onNavigate={() => setDrawerOpen(false)} /></div>
          </div>
        </div>
      )}

      <div className="flex min-h-screen flex-col lg:ps-64">
        {/* פס עליון */}
        <header className="sticky top-0 z-20 border-b border-border bg-background/85 pt-[env(safe-area-inset-top)] backdrop-blur">
          <div className="flex h-14 items-center gap-3 px-4 lg:px-8">
            <button type="button" onClick={() => setDrawerOpen(true)} aria-label="פתיחת תפריט" className="-ms-2 rounded-lg p-2 text-muted-foreground hover:bg-muted lg:hidden">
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
                className="flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm text-muted-foreground shadow-xs transition hover:border-primary/30 hover:text-foreground"
              >
                <Search className="h-4 w-4" />
                <span className="hidden md:inline">{access.business ? 'חיפוש אדם או עמוד' : 'חיפוש עמוד'}</span>
                <kbd className="hidden rounded border border-border px-1 text-[10px] md:inline" dir="ltr">⌘K</kbd>
              </button>
              <NotificationsBell />
              <UserMenu performance={access.performance} />
            </div>
          </div>
        </header>

        <main className={`mx-auto w-full flex-1 px-4 pb-28 pt-6 lg:px-8 lg:pb-10 ${narrow ? 'max-w-3xl' : 'max-w-7xl'}`}>
          <div key={current?.item.to ?? pathname} className="animate-in fade-in-0 slide-in-from-bottom-1 duration-200 motion-reduce:animate-none">
            {children}
          </div>
        </main>
      </div>

      {/* פס תחתון — טלפון */}
      <nav aria-label="קיצורים" className="fixed inset-x-0 bottom-0 z-20 flex border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {mobileItems.map((item) => {
          const Icon = navIcons[item.icon]
          const active = current?.item.to === item.to
          return (
            <NavLink key={item.to} to={item.to} className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active ? 'text-primary' : 'text-muted-foreground'}`}>
              <Icon className="h-5 w-5" />
              <span className="max-w-full truncate px-1">{item.label}</span>
            </NavLink>
          )
        })}
        <button type="button" onClick={() => setDrawerOpen(true)} className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-muted-foreground">
          <MoreHorizontal className="h-5 w-5" />
          <span>עוד</span>
        </button>
      </nav>

      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} groups={groups} searchPeople={access.business} />
    </div>
  )
}

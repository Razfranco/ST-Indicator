import type { ComponentType } from 'react'
import {
  CalendarDays, ChartLine, FolderArchive, GraduationCap, House, Hourglass, Link2, Mic, MonitorPlay,
  Receipt, ShieldCheck, Sparkles, Ticket, TrendingUp, UserCog, UserPlus, Users, Wallet,
} from 'lucide-react'
import type { NavIconKey } from '../../lib/navigation'

export const navIcons: Record<NavIconKey, ComponentType<{ className?: string }>> = {
  home: House,
  recordings: Mic,
  people: Users,
  review: Link2,
  leads: UserPlus,
  trials: Hourglass,
  indicator: TrendingUp,
  course: MonitorPlay,
  coupon: Ticket,
  expenses: Receipt,
  cashflow: ChartLine,
  treasury: Wallet,
  meetings: CalendarDays,
  students: GraduationCap,
  cohorts: UserCog,
  profiles: FolderArchive,
  coverage: ShieldCheck,
  assignments: UserCog,
  ai: Sparkles,
}

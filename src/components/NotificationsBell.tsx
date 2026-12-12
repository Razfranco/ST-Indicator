import { usePeopleDirectory } from '../lib/usePeople'
import { Fragment, useMemo, useState } from 'react'
import { useWebsitePurchases } from '../lib/useWebsitePurchases'
import { useNavigate } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useCustomers } from '../lib/useCustomers'
import { useLeads } from '../lib/useLeads'
import {
  customerExpiringSoon,
  daysUntil,
  followUpCountdown,
  leadAttentionReason,
  needsAccessRemoval,
} from '../lib/businessStats'
import type { Customer } from '../types/business.types'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu'
import type { Lead } from '../types/business.types'
import { websiteReceipts } from '../lib/websiteCashflow'
import { formatILS } from '../lib/format'

function expiringSoonReason(customer: Customer): string {
  const days = daysUntil(customer.subscription_end_date)
  if (days === 0) return 'המנוי מסתיים היום'
  return `המנוי מסתיים בעוד ${days === 1 ? 'יום' : `${days} ימים`}`
}

function followUpReason(lead: Lead): string {
  if (!lead.follow_up_at) return ''
  return `פולו-אפ ${followUpCountdown(lead.follow_up_at).label}`
}

function trialReason(lead: Lead): string {
  if (!lead.trial_week_expiry) return 'תקופת הניסיון מסתיימת'
  const days = daysUntil(lead.trial_week_expiry)
  if (days > 0) return `תקופת הניסיון מסתיימת בעוד ${days === 1 ? 'יום' : `${days} ימים`} (${lead.trial_week_expiry})`
  if (days === 0) return `תקופת הניסיון מסתיימת היום (${lead.trial_week_expiry})`
  return `תקופת הניסיון פגה לפני ${Math.abs(days)} ימים (${lead.trial_week_expiry})`
}

/**
 * תיאור באדום רק עבור מועד שכבר עבר (מנוי/פולו-אפ/תקופת ניסיון) — לא עבור מועד
 * קרוב שעוד לא הגיע. ה-important (!) דרוש כי DropdownMenuItem כופה
 * text-accent-foreground על כל הילדים כש-הפריט ב-focus (ניווט מקלדת/ריחוף).
 */
const reasonClass = (overdue: boolean) => (overdue ? 'text-destructive!' : 'text-muted-foreground')

function loadReadPurchases(storageKey: string): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function NotificationsBell() {
  const { profile } = useAuth()
  if (!profile?.business_access) return null
  return <BusinessNotificationsBell key={profile.id} userId={profile.id} />
}

function BusinessNotificationsBell({ userId }: { userId: string }) {
  const navigate = useNavigate()
  const { customers } = useCustomers()
  const { leads } = useLeads()
  const {trials,orders}=useWebsitePurchases()
  const { links: personLinks, suggestions: personSuggestions } = usePeopleDirectory()
  const autoLinks = personLinks.filter(l => l.method === 'auto' && !l.reviewed_at)
  const websiteAttention=trials.filter(t=>t.redeemed_at && (!t.access_granted_at || !t.notified_at || (!t.access_removed_at && new Date(t.expires_at!).getTime()<=Date.now()+7*86400000)))
  const storageKey = `business:read-website-purchases:${userId}`
  const [readPurchases, setReadPurchases] = useState(() => loadReadPurchases(storageKey))
  const unreadPurchases = useMemo(() => {
    const read = new Set(readPurchases)
    return websiteReceipts(orders).filter(({ order }) => !read.has(order.id))
  }, [orders, readPurchases])

  function markPurchasesRead(ids: string[]) {
    const next = [...new Set([...loadReadPurchases(storageKey), ...readPurchases, ...ids])]
    setReadPurchases(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      // Keep the current session usable when browser storage is unavailable.
    }
  }

  const expiredCustomers = useMemo(() => customers.filter(needsAccessRemoval), [customers])
  const expiringSoonCustomers = useMemo(() => customers.filter(customerExpiringSoon), [customers])
  const followUpLeads = useMemo(
    () =>
      leads.filter((l) => {
        const reason = leadAttentionReason(l)
        return reason === 'follow_up_soon' || reason === 'overdue_follow_up'
      }),
    [leads],
  )
  const trialLeads = useMemo(
    () => leads.filter((l) => leadAttentionReason(l) === 'trial_ending'),
    [leads],
  )
  const count = (autoLinks.length ? 1 : 0) + (personSuggestions.length ? 1 : 0) + expiredCustomers.length + expiringSoonCustomers.length + followUpLeads.length + trialLeads.length + websiteAttention.length + unreadPurchases.length

  const sections = [
    (autoLinks.length > 0 || personSuggestions.length > 0) && (
      <DropdownMenuGroup key="person-links">
        <DropdownMenuLabel>שיוכים לבדיקה</DropdownMenuLabel>
        {autoLinks.length > 0 && (
          <DropdownMenuItem onClick={() => navigate('/business/people/review')} className="flex-col items-start gap-0.5 py-2">
            <span className="font-medium">{autoLinks.length} רשומות שויכו אוטומטית לאנשים קיימים</span>
            <span className="text-xs text-muted-foreground">{autoLinks.slice(0, 3).map(l => l.source_name).join(' · ')}{autoLinks.length > 3 ? '…' : ''}</span>
          </DropdownMenuItem>
        )}
        {personSuggestions.length > 0 && (
          <DropdownMenuItem onClick={() => navigate('/business/people/review')}>
            <span>{personSuggestions.length} התאמות אפשריות (אותו טלפון, שם אחר)</span>
          </DropdownMenuItem>
        )}
      </DropdownMenuGroup>
    ),
    unreadPurchases.length > 0 && (
      <DropdownMenuGroup key="website-purchases">
        <DropdownMenuLabel>רכישות חדשות מהאתר</DropdownMenuLabel>
        {unreadPurchases.length > 1 && (
          <DropdownMenuItem onClick={() => markPurchasesRead(unreadPurchases.map(({ order }) => order.id))}>
            סימון כל התראות הרכישה כנקראו
          </DropdownMenuItem>
        )}
        {unreadPurchases.map(({ order }) => (
          <DropdownMenuItem
            key={order.id}
            onClick={() => {
              markPurchasesRead([order.id])
              navigate(`/business/orders/${order.id}`)
            }}
            className="flex-col items-start gap-0.5 py-2"
          >
            <span className="font-medium">{order.full_name} · הזמנה #{order.order_number}</span>
            <span className="text-xs text-muted-foreground">{order.product_name} · <bdi>{formatILS(order.amount, 2)}</bdi></span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuGroup>
    ),
    websiteAttention.length>0 && <DropdownMenuGroup key="website-trials"><DropdownMenuLabel>מימושי ניסיון באתר</DropdownMenuLabel>{websiteAttention.map(t=><DropdownMenuItem key={t.id} onClick={()=>navigate('/business/trials')}><span>{orders.find(o=>o.id===t.order_id)?.full_name} · {!t.access_granted_at?'נדרש לצרף לאינדיקטור':'ניסיון מסתיים / דורש טיפול'}</span></DropdownMenuItem>)}</DropdownMenuGroup>,
    expiredCustomers.length > 0 && (
      <DropdownMenuGroup key="customers">
        <DropdownMenuLabel>מנויים שפגו — דורשים טיפול</DropdownMenuLabel>
        {expiredCustomers.map((c) => (
          <DropdownMenuItem
            key={c.id}
            onClick={() => navigate(`/business/customers/${c.id}/edit`)}
            className="flex-col items-start gap-0.5 py-2"
          >
            <span className="font-medium text-foreground">{c.full_name}</span>
            <span className="text-xs text-destructive!">
              המנוי פג לפני {Math.abs(daysUntil(c.subscription_end_date))} ימים — יש לסמן &quot;גישה הוסרה&quot; או להאריך
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuGroup>
    ),
    expiringSoonCustomers.length > 0 && (
      <DropdownMenuGroup key="expiring-customers">
        <DropdownMenuLabel>מנויים מסתיימים בקרוב</DropdownMenuLabel>
        {expiringSoonCustomers.map((c) => (
          <DropdownMenuItem
            key={c.id}
            onClick={() => navigate(`/business/customers/${c.id}/edit`)}
            className="flex-col items-start gap-0.5 py-2"
          >
            <span className="font-medium text-foreground">{c.full_name}</span>
            <span className="text-xs text-muted-foreground">{expiringSoonReason(c)}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuGroup>
    ),
    followUpLeads.length > 0 && (
      <DropdownMenuGroup key="followup-leads">
        <DropdownMenuLabel>לידים — פולו-אפ</DropdownMenuLabel>
        {followUpLeads.map((l) => (
          <DropdownMenuItem
            key={l.id}
            onClick={() => navigate(`/business/leads?focus=${l.id}`)}
            className="flex-col items-start gap-0.5 py-2"
          >
            <span className="font-medium text-foreground">{l.full_name}</span>
            <span className={`text-xs ${reasonClass(leadAttentionReason(l) === 'overdue_follow_up')}`}>
              {followUpReason(l)}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuGroup>
    ),
    trialLeads.length > 0 && (
      <DropdownMenuGroup key="trial-leads">
        <DropdownMenuLabel>תקופת ניסיון</DropdownMenuLabel>
        {trialLeads.map((l) => (
          <DropdownMenuItem
            key={l.id}
            onClick={() => navigate(`/business/trials?focus=${l.id}`)}
            className="flex-col items-start gap-0.5 py-2"
          >
            <span className="font-medium text-foreground">{l.full_name}</span>
            <span className={`text-xs ${reasonClass(Boolean(l.trial_week_expiry) && daysUntil(l.trial_week_expiry!) < 0)}`}>
              {trialReason(l)}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuGroup>
    ),
  ].filter(Boolean)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="התראות"
        className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
      >
        <Bell className="h-5 w-5" />
        {count > 0 && (
          <span className="absolute -top-1 -end-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-semibold text-white">
            {count}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        {sections.length === 0 ? (
          <p className="px-2 py-3 text-center text-sm text-muted-foreground">אין התראות כרגע</p>
        ) : (
          sections.map((section, i) => (
            <Fragment key={i}>
              {i > 0 && <DropdownMenuSeparator />}
              {section}
            </Fragment>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

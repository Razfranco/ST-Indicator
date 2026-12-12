import { useMemo } from 'react'
import { useCustomers } from './useCustomers'
import { useLeads } from './useLeads'
import { useWebsitePurchases } from './useWebsitePurchases'
import { usePeopleDirectory } from './usePeople'
import { customerExpiringSoon, leadAttentionReason, needsAccessRemoval } from './businessStats'

/** כל מה שדורש טיפול בצד העסקי — משותף לפעמון ולמסך הבית */
export function useBusinessAttention() {
  const { customers, loading: customersLoading } = useCustomers()
  const { leads, loading: leadsLoading } = useLeads()
  const { trials, orders } = useWebsitePurchases()
  const { people, links: personLinks, suggestions: personSuggestions } = usePeopleDirectory()

  return useMemo(() => {
    const autoLinks = personLinks.filter((l) => l.method === 'auto' && !l.reviewed_at)
    const websiteAttention = trials.filter(
      (t) =>
        t.redeemed_at &&
        (!t.access_granted_at ||
          !t.notified_at ||
          (!t.access_removed_at && new Date(t.expires_at!).getTime() <= Date.now() + 7 * 86400000)),
    )
    const expiredCustomers = customers.filter(needsAccessRemoval)
    const expiringSoonCustomers = customers.filter(customerExpiringSoon)
    const followUpLeads = leads.filter((l) => {
      const reason = leadAttentionReason(l)
      return reason === 'follow_up_soon' || reason === 'overdue_follow_up'
    })
    const trialLeads = leads.filter((l) => leadAttentionReason(l) === 'trial_ending')
    return {
      loading: customersLoading || leadsLoading,
      customers,
      leads,
      orders,
      people,
      autoLinks,
      personSuggestions,
      websiteAttention,
      expiredCustomers,
      expiringSoonCustomers,
      followUpLeads,
      trialLeads,
    }
  }, [customers, leads, trials, orders, people, personLinks, personSuggestions, customersLoading, leadsLoading])
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { readAllPages } from './supabasePages'
import { supabase } from './supabaseClient'
import type { WebsiteReceipt } from './websiteCashflow'

export function useWebsiteCashflowAmounts(asOf: string) {
  const [amounts, setAmounts] = useState<Map<string, number> | null>(null)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)

  const refresh = useCallback(async () => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const { signal } = controller
    try {
      const rows = await readAllPages((from, to) => supabase.from('website_cashflow_amounts')
        .select('id:order_id,gross_cents').order('order_id').range(from, to).abortSignal(signal))
      if (signal.aborted) return
      setAmounts(new Map(rows.map(row => [row.id, row.gross_cents])))
      setError('')
    } catch {
      if (!signal.aborted) setError('טעינת תיקוני הסכומים נכשלה. יש לנסות שוב.')
    }
  }, [])

  useEffect(() => {
    if (asOf) void refresh()
    return () => request.current?.abort()
  }, [asOf, refresh])

  async function save(receipt: WebsiteReceipt, grossCents: number) {
    const orderId = receipt.order.id
    const original = Math.round(receipt.order.amount * 100)
    if (grossCents === receipt.grossCents) return
    const table = supabase.from('website_cashflow_amounts')
    // Match the amount shown when the editor opened to avoid overwriting a concurrent edit.
    const change = !receipt.adjusted
      ? table.insert({ order_id: orderId, gross_cents: grossCents })
      : grossCents === original
        ? table.delete().eq('order_id', orderId).eq('gross_cents', receipt.grossCents)
        : table.update({ gross_cents: grossCents }).eq('order_id', orderId).eq('gross_cents', receipt.grossCents)
    const { data, error } = await change.select('order_id').maybeSingle()
    if (error || !data) {
      void refresh()
      if (error?.code === '23505' || !error) {
        throw new Error('הסכום השתנה מאז פתיחת העריכה. סגור את החלון ובדוק את הסכום העדכני.')
      }
      throw new Error('לא ניתן לשמור את הסכום. יש לנסות שוב.')
    }
    request.current?.abort()
    setAmounts(current => {
      const next = new Map(current)
      if (grossCents === original) next.delete(orderId)
      else next.set(orderId, grossCents)
      return next
    })
  }

  return { amounts, error, refresh, save }
}

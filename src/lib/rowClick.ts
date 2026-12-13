/**
 * האם לחיצה על שורת טבלה צריכה לפתוח אותה.
 * לא פותחים כשמסמנים טקסט (למשל העתקת טלפון) או כשהלחיצה הייתה על רכיב פעיל בתוך השורה.
 */
export function isRowOpenClick(e: { target: EventTarget | null; currentTarget: EventTarget | null }): boolean {
  const sel = typeof window !== 'undefined' ? window.getSelection() : null
  if (sel && !sel.isCollapsed && sel.toString().trim() !== '') return false
  const target = e.target as Element | null
  const interactive = target?.closest?.('a,button,input,select,textarea,label,[role="menuitem"],[role="checkbox"]')
  if (interactive && interactive !== e.currentTarget) return false
  return true
}

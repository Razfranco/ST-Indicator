import type { ReactNode } from 'react'

/** הניווט העסקי עבר לתפריט הצד של המעטפת (AppShell); נשאר רק המרווח של התוכן */
export function BusinessLayout({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-4 pb-6">{children}</div>
}

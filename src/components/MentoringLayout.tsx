import { RecordingAlerts } from '../pages/mentoring/RecordingAlerts'
import { MentoringAlerts } from '../pages/mentoring/MentoringAlerts'
import type { ReactNode } from 'react'

/** הניווט של האקדמיה עבר לתפריט הצד של המעטפת (AppShell); התראות המנטורינג נשארות בראש העמוד */
export function MentoringLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 pb-6">
      <RecordingAlerts />
      <MentoringAlerts />
      {children}
    </div>
  )
}

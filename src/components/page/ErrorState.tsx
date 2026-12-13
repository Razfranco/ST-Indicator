import { CircleAlert, RotateCw } from 'lucide-react'
import { Button } from '../ui/button'

/** שגיאה בטעינה: מה קרה + מה לעשות + ניסיון נוסף (DESIGN.md §6) */
export function ErrorState({ title = 'לא הצלחנו לטעון את הנתונים', message, onRetry }: { title?: string; message?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-start gap-3 rounded-lg border border-negative/30 bg-negative-subtle px-4 py-3 text-sm">
      <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-negative" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-semibold text-negative">{title}</span>
        <span className="text-foreground/80">{message ? `${message}. ` : ''}בדקו את החיבור לאינטרנט ונסו שוב. אם זה חוזר, פנו למנהל המערכת.</span>
      </div>
      {onRetry && <Button variant="outline" size="sm" onClick={onRetry}><RotateCw />ניסיון נוסף</Button>}
    </div>
  )
}

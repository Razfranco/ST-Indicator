import { useEffect, useState } from 'react'
import { Mic, MonitorUp, Pause, Play, Square } from 'lucide-react'
import { Button } from '../../components/ui/button'
import { Alert, AlertDescription } from '../../components/ui/alert'
import { formatElapsed, recordingFilename } from '../../lib/recordingFormat'
import { deleteSession, pendingSessions, sessionBlob, type RecordingSession } from '../../lib/recordingStore'
import { useMeetingRecorder, type RecorderSource } from '../../lib/useMeetingRecorder'

/** הקלטה ישירה מדף הפגישה. בסיום הקובץ עובר לזרימת ההעלאה הקיימת דרך onRecorded. */
export function MeetingRecorder({
  meetingId,
  disabled,
  onRecorded,
  deferred = false,
  onActiveChange,
}: {
  meetingId: string
  disabled: boolean
  onRecorded: (file: File, sessionId: string) => void
  deferred?: boolean
  onActiveChange?: (active: boolean) => void
}) {
  const rec = useMeetingRecorder(meetingId, onRecorded)
  const [source, setSource] = useState<RecorderSource>('mic')
  const [pending, setPending] = useState<RecordingSession[]>([])
  const active = rec.state === 'recording' || rec.state === 'paused' || rec.state === 'finishing'
  const capturing = active || rec.state === 'starting'

  useEffect(() => { onActiveChange?.(capturing) }, [capturing, onActiveChange])

  useEffect(() => {
    if (rec.state !== 'idle') return
    let cancelled = false
    void pendingSessions(meetingId).then(s => { if (!cancelled) setPending(s) })
    return () => { cancelled = true }
  }, [meetingId, rec.state])

  async function recover(session: RecordingSession) {
    const blob = await sessionBlob(session)
    if (!blob) { await deleteSession(session.id); setPending(p => p.filter(s => s.id !== session.id)); return }
    const file = new File([blob], recordingFilename(session.extension, new Date(session.startedAt)), { type: blob.type.split(';')[0] })
    onRecorded(file, session.id)
  }

  async function discard(session: RecordingSession) {
    if (!window.confirm('למחוק את ההקלטה השמורה במכשיר? לא ניתן לשחזר.')) return
    await deleteSession(session.id)
    setPending(p => p.filter(s => s.id !== session.id))
  }

  if (!rec.supported) {
    return <p className="text-sm text-muted-foreground">הדפדפן הזה אינו תומך בהקלטה ישירה. אפשר להקליט במכשיר ולהעלות את הקובץ למטה.</p>
  }

  return (
    <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium">הקלטה ישירה</p>
        {active && (
          <span className="flex items-center gap-2 font-mono text-sm tabular-nums" dir="ltr">
            <span className={`h-2.5 w-2.5 rounded-full ${rec.state === 'recording' ? 'animate-pulse bg-destructive' : 'bg-muted-foreground'}`} />
            {formatElapsed(rec.elapsedMs)}
          </span>
        )}
      </div>

      {pending.length > 0 && !active && pending.map(s => (
        <Alert key={s.id}>
          <AlertDescription className="flex flex-wrap items-center gap-2">
            <span>נמצאה הקלטה מ־{new Date(s.startedAt).toLocaleString('he-IL')} ששמורה במכשיר ולא הועלתה.</span>
            <Button type="button" size="sm" disabled={disabled} onClick={() => void recover(s)}>{deferred ? 'בחירה לשיוך' : 'העלאה לעיבוד'}</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => void discard(s)}>מחיקה</Button>
          </AlertDescription>
        </Alert>
      ))}

      {!active && (
        <>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="מקור ההקלטה">
            <SourceOption selected={source === 'mic'} onSelect={() => setSource('mic')} icon={<Mic className="h-4 w-4" />}
              title="מיקרופון" hint="פגישה פנים מול פנים, או מכל מכשיר" />
            {rec.tabSupported && (
              <SourceOption selected={source === 'tab'} onSelect={() => setSource('tab')} icon={<MonitorUp className="h-4 w-4" />}
                title="שיחת Google Meet" hint='לשונית השיחה + המיקרופון. בחלון השיתוף: לבחור את הלשונית ולסמן "שיתוף אודיו"' />
            )}
          </div>
          <Button type="button" disabled={disabled || rec.state === 'starting'} onClick={() => void rec.start(source)}>
            <Mic className="h-4 w-4" /> {rec.state === 'starting' ? 'מתחיל…' : 'התחלת הקלטה'}
          </Button>
          <p className="text-xs text-muted-foreground">
            שיחות WhatsApp ושיחות בטלפון לא ניתנות להקלטה מהדפדפן (מערכת ההפעלה חוסמת) — רק הקול שלך ייקלט. לשיחות כאלה עדיף להקליט באמצעי אחר ולהעלות קובץ.
          </p>
        </>
      )}

      {active && (
        <>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full bg-primary transition-[width] duration-200" style={{ width: `${Math.round(rec.level * 100)}%` }} />
          </div>
          <div className="flex flex-wrap gap-2">
            {rec.state === 'recording' && <Button type="button" variant="outline" onClick={rec.pause}><Pause className="h-4 w-4" /> השהיה</Button>}
            {rec.state === 'paused' && <Button type="button" variant="outline" onClick={rec.resume}><Play className="h-4 w-4" /> המשך</Button>}
            <Button type="button" disabled={rec.state === 'finishing'} onClick={rec.finish}>
              <Square className="h-4 w-4" /> {rec.state === 'finishing' ? 'מסיים…' : deferred ? 'סיום הקלטה' : 'סיום ושליחה לעיבוד'}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            ההקלטה נשמרת במכשיר כל כמה שניות. יש להשאיר את הדף פתוח; בטלפון — לא לנעול את המסך.
          </p>
        </>
      )}

      {rec.backupFailed && <p className="text-xs text-amber-700">הגיבוי המקומי אינו זמין בדפדפן הזה (למשל בגלישה פרטית). ההקלטה ממשיכה, אך סגירת הדף תאבד אותה.</p>}
      {rec.notice && <p role="status" className="text-sm text-amber-700">{rec.notice}</p>}
      {rec.error && <Alert variant="destructive"><AlertDescription role="alert">{rec.error}</AlertDescription></Alert>}
    </div>
  )
}

function SourceOption({ selected, onSelect, icon, title, hint }: { selected: boolean; onSelect: () => void; icon: React.ReactNode; title: string; hint: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`flex max-w-72 flex-1 flex-col items-start gap-1 rounded-lg border p-3 text-start transition ${selected ? 'border-primary bg-primary/5' : 'border-border bg-card'}`}
    >
      <span className="flex items-center gap-2 text-sm font-semibold">{icon}{title}</span>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </button>
  )
}

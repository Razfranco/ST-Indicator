import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Upload } from 'lucide-react'
import { Alert, AlertDescription } from '../components/ui/alert'
import { Button } from '../components/ui/button'
import { Card, CardContent } from '../components/ui/card'
import { Input } from '../components/ui/input'
import { Label } from '../components/ui/label'
import { Textarea } from '../components/ui/textarea'
import { filterInputClass } from '../components/BusinessFormControls'
import type { NavAccess } from '../lib/navigation'
import { prepareRecording, validateLocalRecording } from '../lib/recordingCompression'
import { deleteSession } from '../lib/recordingStore'
import { assignBusinessRecording, assignMentoringRecording } from '../lib/recordings'
import { useMentorshipMeetings } from '../lib/useMentorshipMeetings'
import { useStudents } from '../lib/useStudents'
import { toast } from '../components/ui/toast'
import { MeetingRecorder } from './mentoring/MeetingRecorder'

type Draft = { id: string; file: File; sessionId?: string }
type Target = '' | 'mentoring' | 'business'

export function RecordingsPage({ userId, access }: { userId: string; access: NavAccess }) {
  const navigate = useNavigate()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [preview, setPreview] = useState('')
  const [target, setTarget] = useState<Target>(access.business === access.mentor ? '' : access.business ? 'business' : 'mentoring')
  const [consent, setConsent] = useState(false)
  const [meetingId, setMeetingId] = useState('')
  const [title, setTitle] = useState('')
  const [purpose, setPurpose] = useState('')
  const [focus, setFocus] = useState('')
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')
  const [busy, setBusy] = useState(false)
  const [capturing, setCapturing] = useState(false)
  const submission = useRef(false)
  const prepared = useRef<{ draft: Draft; file: File } | null>(null)
  const controller = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!draft) return
    const url = URL.createObjectURL(draft.file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [draft])
  useEffect(() => () => controller.current?.abort(), [])

  function selectFile(file: File, sessionId?: string) {
    setError('')
    try {
      validateLocalRecording(file)
      prepared.current = null
      setDraft({ id: sessionId ?? crypto.randomUUID(), file, sessionId })
      setCapturing(false)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!draft || !consent || submission.current) return
    if (target === 'mentoring' ? !access.mentor || !meetingId :
      target === 'business' ? !access.business || !title.trim() || !purpose.trim() || !focus.trim() : true) {
      setError('יש לבחור יעד ולמלא את פרטי הפגישה.')
      return
    }
    submission.current = true
    setBusy(true)
    setError('')
    const current = new AbortController()
    controller.current = current
    try {
      setProgress('מכין את ההקלטה להעלאה…')
      const file = prepared.current?.draft === draft ? prepared.current.file :
        (await prepareRecording(draft.file, {
          signal: current.signal,
          onProgress: value => setProgress(`דחיסה במכשיר · ${Math.floor(value * 100)}%`),
        })).file
      if (current.signal.aborted) return
      prepared.current = { draft, file }
      setProgress('מעלה את ההקלטה לאחסון פרטי…')
      const uploaded = () => setProgress('משייך ושולח לעיבוד…')
      if (target === 'mentoring') await assignMentoringRecording(draft.id, meetingId, file, uploaded)
      else await assignBusinessRecording(draft.id, file, { title: title.trim(), purpose: purpose.trim(), focus: focus.trim() }, uploaded)
      if (draft.sessionId) await deleteSession(draft.sessionId).catch(() => undefined)
      if (current.signal.aborted) return
      toast.add({ type: 'success', title: 'ההקלטה שויכה לפגישה' })
      navigate(target === 'mentoring' ? `/mentoring/meetings/${meetingId}/edit` : `/business/meetings/${draft.id}`)
    } catch (err) {
      if (!current.signal.aborted) setError((err as Error).message)
    } finally {
      controller.current = null
      submission.current = false
      if (!current.signal.aborted) {
        setProgress('')
        setBusy(false)
      }
    }
  }

  return <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 pb-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="font-heading text-2xl font-semibold">הקלטות</h1>
      {access.business && <Link className="text-sm font-medium text-primary underline-offset-4 hover:underline" to="/business/meetings">פגישות עסקיות</Link>}
    </header>
    <Card>
      <CardContent className="space-y-4">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={consent} disabled={busy || capturing} onChange={event => setConsent(event.target.checked)} />
          התקבלה הסכמת המשתתפים להקלטה ולעיבוד
        </label>
        {!draft && <>
          <MeetingRecorder meetingId={`recordings:${userId}`} disabled={!consent} onRecorded={selectFile} onActiveChange={setCapturing} deferred />
          <div className="space-y-2">
            <Label htmlFor="recording-upload"><Upload className="size-4" />בחירת קובץ הקלטה</Label>
            <Input id="recording-upload" type="file" accept=".mp3,.mp4,.mpeg,.mpga,.m4a,.wav,.webm" disabled={!consent || capturing}
              onChange={event => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) selectFile(file)
              }} />
          </div>
        </>}
        {draft && <form onSubmit={submit} className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
            <div className="min-w-0 space-y-2">
              <p className="break-all text-sm font-medium">{draft.file.name}</p>
              {preview && <audio aria-label="האזנה להקלטה" controls src={preview} className="max-w-full" />}
            </div>
            <Button type="button" variant="outline" disabled={busy} onClick={() => { setError(''); setPreview(''); setDraft(null) }}>בחירת הקלטה אחרת</Button>
          </div>
          <fieldset disabled={busy} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="recording-target">שיוך ההקלטה</Label>
              <select id="recording-target" required className={filterInputClass} value={target}
                onChange={event => setTarget(event.target.value as Target)}>
                <option value="">בחרו יעד</option>
                {access.mentor && <option value="mentoring">פגישת מנטורינג</option>}
                {access.business && <option value="business">פגישה עסקית</option>}
              </select>
            </div>
            {target === 'mentoring' && access.mentor && <MentoringMeetingField value={meetingId} onChange={setMeetingId} />}
            {target === 'business' && access.business && <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="recording-title">שם הפגישה</Label>
                <Input id="recording-title" value={title} onChange={event => setTitle(event.target.value)} maxLength={200} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="recording-purpose">מהות הפגישה</Label>
                <Textarea id="recording-purpose" value={purpose} onChange={event => setPurpose(event.target.value)} maxLength={2000} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="recording-focus">מה חשוב לחלץ מהפגישה?</Label>
                <Textarea id="recording-focus" placeholder="למשל החלטות על התקציב, התחייבויות ולוחות זמנים" value={focus}
                  onChange={event => setFocus(event.target.value)} maxLength={4000} required />
              </div>
            </div>}
          </fieldset>
          <Button type="submit" disabled={!consent || !target || busy}>שיוך והפקת סיכום</Button>
        </form>}
        {progress && <p role="status" className="text-sm text-muted-foreground">{progress}</p>}
        {error && <Alert variant="destructive"><AlertDescription role="alert">{error}</AlertDescription></Alert>}
      </CardContent>
    </Card>
  </div>
}

function MentoringMeetingField({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { meetings, loading, error } = useMentorshipMeetings()
  const { students } = useStudents()
  const eligible = meetings.filter(meeting => meeting.consent_given)
  const names = new Map(students.map(student => [student.id, student.display_name]))
  return <div className="space-y-2">
    <Label htmlFor="recording-mentoring-meeting">פגישת מנטורינג</Label>
    <select id="recording-mentoring-meeting" required className={filterInputClass} value={value}
      onChange={event => onChange(event.target.value)}>
      <option value="">בחרו פגישה</option>
      {eligible.map(meeting => <option key={meeting.id} value={meeting.id}>
        {names.get(meeting.student_id) ?? 'פגישה'} · {new Date(meeting.starts_at).toLocaleString('he-IL')}
      </option>)}
    </select>
    {loading && <p role="status" className="text-sm text-muted-foreground">טוען פגישות…</p>}
    {error && <p role="alert" className="text-sm text-destructive">טעינת הפגישות נכשלה.</p>}
    {!loading && !error && !eligible.length && <p className="text-sm text-muted-foreground">אפשר לשייך לפגישה לאחר ששומרים בה הסכמה להקלטה ולתמלול.</p>}
  </div>
}

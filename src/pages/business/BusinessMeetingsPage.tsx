import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowRight, Download, Mic } from 'lucide-react'
import { Button } from '../../components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card'
import { Alert, AlertDescription } from '../../components/ui/alert'
import { Badge } from '../../components/ui/badge'
import {
  BUSINESS_RECORDINGS_BUCKET, BUSINESS_RECORDING_COLUMNS, businessRecordingActive, businessRecordingRequest,
  businessRecordingStatus, type BusinessRecording, type BusinessSummary,
} from '../../lib/recordings'
import { aiError } from '../../lib/mentoringAi'
import { supabase } from '../../lib/supabaseClient'

function summarySections(summary: BusinessSummary): { title: string; items: string[] }[] {
  return [
    { title: 'הנקודות שביקשת לחלץ', items: summary.focus_points.map(point => `${point.topic} — ${point.finding}`) },
    { title: 'החלטות', items: summary.decisions },
    { title: 'משימות להמשך', items: summary.action_items.map(item => [item.task, item.owner, item.due].filter(Boolean).join(' · ')) },
    { title: 'שאלות פתוחות', items: summary.open_questions },
  ].filter(section => section.items.length > 0)
}

function downloadSummary(recording: BusinessRecording, summary: BusinessSummary) {
  const text = [recording.title, recording.purpose, summary.overview, ...summarySections(summary).map(
    section => [section.title, ...section.items.map(item => `• ${item}`)].join('\n'),
  )].join('\n\n')
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'סיכום פגישה עסקית.txt'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function BusinessMeetingsPage() {
  const { id } = useParams()
  const [result, setResult] = useState<{ id: string | undefined; meetings: BusinessRecording[] }>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [audio, setAudio] = useState<{ id: string; url: string }>()
  const refresh = useCallback(async (signal: AbortSignal) => {
    let query = supabase.from('business_meeting_recordings').select(BUSINESS_RECORDING_COLUMNS)
      .order('created_at', { ascending: false }).abortSignal(signal)
    if (id) query = query.eq('id', id)
    const response = await query
    if (signal.aborted) return
    if (response.error) {
      setError('טעינת הפגישות העסקיות נכשלה.')
      return
    }
    setResult({ id, meetings: response.data })
  }, [id])
  const meetings = result?.id === id ? result?.meetings : undefined
  const active = meetings?.some(meeting => businessRecordingActive(meeting.status)) ?? false

  useEffect(() => {
    const controller = new AbortController()
    void refresh(controller.signal)
    return () => controller.abort()
  }, [refresh])

  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    const timer = window.setInterval(() => {
      void refresh(controller.signal)
      if (!document.hidden) void businessRecordingRequest({ action: 'kick' }).catch(() => undefined)
    }, 8000)
    return () => {
      controller.abort()
      window.clearInterval(timer)
    }
  }, [active, refresh])

  async function retry(recording: BusinessRecording) {
    setError('')
    setBusy(true)
    try {
      await businessRecordingRequest({ action: 'enqueue', id: recording.id })
      await refresh(new AbortController().signal)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function listen(recording: BusinessRecording) {
    setError('')
    const { data, error: audioError } = await supabase.storage.from(BUSINESS_RECORDINGS_BUCKET)
      .createSignedUrl(recording.recording_path, 3600)
    if (audioError || !data?.signedUrl) {
      setError('ההקלטה עדיין לא זמינה להאזנה.')
      return
    }
    setAudio({ id: recording.id, url: data.signedUrl })
  }

  const meeting = id ? meetings?.[0] : undefined
  return <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1">
        {id && <Link className="inline-flex items-center gap-1 text-sm text-primary" to="/business/meetings">
          <ArrowRight className="size-4" /> כל הפגישות העסקיות
        </Link>}
        <h1 className="font-heading text-2xl font-semibold">{meeting?.title ?? 'פגישות עסקיות'}</h1>
      </div>
      <Link to="/recordings" className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground">
        <Mic className="size-4" /> הקלטה חדשה
      </Link>
    </header>
    {error && <Alert variant="destructive"><AlertDescription role="alert">{error}</AlertDescription></Alert>}
    {!meetings && !error && <p role="status" className="text-sm text-muted-foreground">טוען פגישות…</p>}
    {meetings?.length === 0 && <p className="text-sm text-muted-foreground">{id ? 'הפגישה לא נמצאה.' : 'עדיין אין פגישות עסקיות שמורות.'}</p>}
    {!id && meetings?.map(recording => <Link key={recording.id} to={`/business/meetings/${recording.id}`} className="rounded-xl focus-visible:outline-2 focus-visible:outline-primary">
      <Card className="transition hover:border-primary/50">
        <CardContent className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-medium">{recording.title}</p>
            <p className="text-sm text-muted-foreground">{new Date(recording.created_at).toLocaleString('he-IL')}</p>
          </div>
          <Badge variant="outline">{businessRecordingStatus[recording.status]}</Badge>
        </CardContent>
      </Card>
    </Link>)}
    {meeting && <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>תיעוד הפגישה</CardTitle>
        <Badge variant="outline" role="status">{businessRecordingStatus[meeting.status]}</Badge>
      </CardHeader>
      <CardContent className="space-y-5">
        <dl className="space-y-4 text-sm">
          <div><dt className="font-medium">מהות הפגישה</dt><dd className="whitespace-pre-wrap text-muted-foreground">{meeting.purpose}</dd></div>
          <div><dt className="font-medium">דגשים לסיכום</dt><dd className="whitespace-pre-wrap text-muted-foreground">{meeting.summary_focus}</dd></div>
        </dl>
        <div className="flex flex-wrap gap-2">
          {meeting.status !== 'uploaded' && <Button variant="outline" onClick={() => void listen(meeting)}>האזנה להקלטה</Button>}
          {(meeting.status === 'uploaded' || meeting.status === 'failed') &&
            <Button disabled={busy} onClick={() => void retry(meeting)}>שליחה לעיבוד</Button>}
          {meeting.summary && <Button variant="outline" onClick={() => downloadSummary(meeting, meeting.summary!)}>
            <Download className="size-4" /> הורדת סיכום
          </Button>}
        </div>
        {audio?.id === meeting.id && <audio aria-label="הקלטת הפגישה" controls src={audio.url} className="max-w-full" />}
        {meeting.error_code && <p role="alert" className="text-sm text-destructive">{aiError(meeting.error_code)}</p>}
        {meeting.summary && <div className="space-y-5 border-t pt-5">
          <div className="space-y-2">
            <h2 className="font-heading text-lg font-semibold">סיכום הפגישה</h2>
            <p className="whitespace-pre-wrap leading-relaxed">{meeting.summary.overview}</p>
          </div>
          {summarySections(meeting.summary).map(section => <div key={section.title} className="space-y-2">
            <h3 className="font-medium">{section.title}</h3>
            <ul className="list-disc space-y-1 ps-5">{section.items.map((item, index) => <li key={index}>{item}</li>)}</ul>
          </div>)}
        </div>}
      </CardContent>
    </Card>}
  </div>
}

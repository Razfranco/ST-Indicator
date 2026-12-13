import { aiError, mentoringRequest, type AiRun } from './mentoringAi'
import { supabase } from './supabaseClient'

export const BUSINESS_RECORDINGS_BUCKET = 'business-meeting-recordings'
export const BUSINESS_RECORDING_COLUMNS = 'id,created_at,title,purpose,summary_focus,recording_path,status,summary,error_code,completed_at'

export type BusinessSummary = {
  overview: string
  focus_points: { topic: string; finding: string }[]
  decisions: string[]
  action_items: { task: string; owner: string; due: string }[]
  open_questions: string[]
}
export type BusinessRecording = {
  id: string
  created_at: string
  title: string
  purpose: string
  summary_focus: string
  recording_path: string
  status: 'uploaded' | 'waiting' | 'transcribing' | 'summarizing' | 'completed' | 'failed'
  summary: BusinessSummary | null
  error_code: string | null
  completed_at: string | null
}

export const businessRecordingStatus: Record<BusinessRecording['status'], string> = {
  uploaded: 'ממתינה לשליחה לעיבוד',
  waiting: 'בתור לעיבוד',
  transcribing: 'בתמלול',
  summarizing: 'בהפקת סיכום',
  completed: 'הסיכום מוכן',
  failed: 'העיבוד נעצר',
}
export const businessRecordingActive = (status: BusinessRecording['status']) =>
  status === 'waiting' || status === 'transcribing' || status === 'summarizing'

export async function businessRecordingRequest(request: { action: 'enqueue'; id: string } | { action: 'kick' }) {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw Error(aiError('unauthorized'))
  const response = await fetch('/api/business-recordings', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    credentials: 'omit',
    cache: 'no-store',
  })
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw Error(aiError(data?.error ?? 'unavailable'))
  }
}

export async function uploadRecording(bucket: string, path: string, file: File, resume = false) {
  const storage = supabase.storage.from(bucket)
  const { error } = await storage.upload(path, file, {
    upsert: false, contentType: file.type || 'application/octet-stream',
  })
  if (!error) return
  if (resume) {
    const { data } = await storage.info(path)
    if (data?.size === file.size) return
  }
  throw Error('העלאת ההקלטה לא הושלמה. אפשר לנסות שוב.')
}

export async function assignMentoringRecording(id: string, meetingId: string, file: File, onUploaded: () => void) {
  const { data: existing, error } = await supabase.from('meeting_ai_runs')
    .select('id,meeting_id,recording_path,filename,audio_bytes,status,queue_state')
    .eq('id', id).maybeSingle()
  if (error) throw Error(aiError('database_unavailable'))
  if (existing && (existing.meeting_id !== meetingId || existing.filename !== file.name || existing.audio_bytes !== file.size))
    throw Error('כבר התחילה העלאה של ההקלטה עם שיוך אחר. יש לבחור את אותה פגישה כדי להמשיך.')
  if (existing?.queue_state === 'waiting' || existing?.queue_state === 'running' || existing?.status === 'completed') return

  const health = await mentoringRequest<{ ready: boolean; backgroundReady?: boolean }>()
  if (!health.ready) throw Error(aiError('not_configured'))
  const run = existing ?? await mentoringRequest<AiRun>({
    action: 'create', id, meetingId, fromTranscript: false, filename: file.name, bytes: file.size,
  })
  if (!run.recording_path) throw Error(aiError('audio_invalid'))
  await uploadRecording('mentoring-recordings', run.recording_path, file, Boolean(existing))
  onUploaded()
  if (health.backgroundReady) {
    await mentoringRequest({ action: 'enqueue', id })
    return
  }
  for (let step = 0; step < 2; step++) {
    const result = await mentoringRequest<AiRun>({ action: 'process', id })
    if (result.status === 'completed') return
  }
  throw Error(aiError('processing_failed'))
}

export async function assignBusinessRecording(id: string, file: File, details: { title: string; purpose: string; focus: string }, onUploaded: () => void) {
  const { data: path, error } = await supabase.rpc('create_business_recording', {
    p_id: id, p_title: details.title, p_purpose: details.purpose, p_focus: details.focus,
    p_extension: file.name.split('.').pop()?.toLowerCase() ?? '', p_bytes: file.size, p_consent: true,
  })
  if (error || typeof path !== 'string') throw Error(aiError(error?.message ?? 'database_unavailable'))
  await uploadRecording(BUSINESS_RECORDINGS_BUCKET, path, file, true)
  onUploaded()
  await businessRecordingRequest({ action: 'enqueue', id })
}

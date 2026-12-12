export type RecordingExtension = 'webm' | 'm4a'
export type RecordingFormat = { mimeType: string; extension: RecordingExtension }

/** קצב נמוך לדיבור: שעה ≈ 11MB, כך שהקובץ עולה מהר ונכנס למגבלת התמלול בלי דחיסה */
export const RECORDING_BITS_PER_SECOND = 24_000
export const RECORDING_TIMESLICE_MS = 5_000

const candidates: RecordingFormat[] = [
  { mimeType: 'audio/webm;codecs=opus', extension: 'webm' },
  { mimeType: 'audio/webm', extension: 'webm' },
  { mimeType: 'audio/mp4', extension: 'm4a' },
]

/** Chrome/Firefox מקליטים WebM; Safari מקליט MP4 (נשמר כ-m4a). שתי הסיומות מתקבלות בשרת. */
export function pickRecordingFormat(isSupported: (mimeType: string) => boolean): RecordingFormat | null {
  return candidates.find(c => isSupported(c.mimeType)) ?? null
}

export function recordingFilename(extension: RecordingExtension, date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `הקלטה-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.${extension}`
}

export function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

/**
 * הקלטת שמע של לשונית (Google Meet) עובדת רק בדפדפני Chromium/Firefox במחשב.
 * Safari ודפדפני טלפון לא מעבירים שמע בשיתוף מסך.
 */
export function canCaptureTabAudio(nav: { mediaDevices?: { getDisplayMedia?: unknown }; userAgent: string }): boolean {
  if (typeof nav.mediaDevices?.getDisplayMedia !== 'function') return false
  const ua = nav.userAgent
  if (/iPhone|iPad|Android|Mobile/i.test(ua)) return false
  const safari = /Safari/.test(ua) && /Version\//.test(ua) && !/Chrome|Chromium|Edg\//.test(ua)
  return !safari
}

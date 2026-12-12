import { useCallback, useEffect, useRef, useState } from 'react'
import {
  pickRecordingFormat,
  recordingFilename,
  canCaptureTabAudio,
  RECORDING_BITS_PER_SECOND,
  RECORDING_TIMESLICE_MS,
} from './recordingFormat'
import { appendChunk, startSession } from './recordingStore'

export type RecorderSource = 'mic' | 'tab'
export type RecorderState = 'idle' | 'starting' | 'recording' | 'paused' | 'finishing'

type Live = {
  recorder: MediaRecorder
  streams: MediaStream[]
  ctx: AudioContext
  analyser: AnalyserNode
  chunks: Blob[]
  sessionId: string
  extension: 'webm' | 'm4a'
  mimeType: string
  startedAt: Date
  wakeLock: WakeLockSentinel | null
  flushTimer: number
}

function permissionMessage(e: unknown): string {
  const name = (e as DOMException)?.name
  if (name === 'NotAllowedError') return 'לא ניתנה הרשאה. יש לאשר גישה למיקרופון (ולשיתוף הלשונית) בדפדפן ולנסות שוב.'
  if (name === 'NotFoundError') return 'לא נמצא מיקרופון במכשיר.'
  if (name === 'NotReadableError') return 'המיקרופון תפוס על ידי אפליקציה אחרת. סגרו אותה ונסו שוב.'
  return 'לא ניתן היה להתחיל הקלטה בדפדפן הזה.'
}

/**
 * הקלטת פגישה בדפדפן: מיקרופון, או לשונית שיחה (Google Meet) + מיקרופון מעורבבים למונו.
 * מנות נשמרות בגיבוי מקומי כל 5 שניות; בסיום מוחזר קובץ אחד מוכן להעלאה.
 */
export function useMeetingRecorder(meetingId: string, onRecorded: (file: File, sessionId: string) => void) {
  const [state, setState] = useState<RecorderState>('idle')
  const [elapsedMs, setElapsedMs] = useState(0)
  const [level, setLevel] = useState(0)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [backupFailed, setBackupFailed] = useState(false)
  const live = useRef<Live | null>(null)
  const clock = useRef({ accumulated: 0, since: 0 })
  const onRecordedRef = useRef(onRecorded)
  onRecordedRef.current = onRecorded

  const supported = typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia &&
    !!pickRecordingFormat(m => MediaRecorder.isTypeSupported(m))
  const tabSupported = supported && canCaptureTabAudio(navigator)

  const release = useCallback(() => {
    const l = live.current
    if (!l) return
    window.clearInterval(l.flushTimer)
    l.streams.forEach(s => s.getTracks().forEach(t => t.stop()))
    void l.ctx.close().catch(() => undefined)
    void l.wakeLock?.release().catch(() => undefined)
    live.current = null
  }, [])

  const requestWakeLock = useCallback(async () => {
    if (!live.current || !('wakeLock' in navigator)) return
    try { live.current.wakeLock = await navigator.wakeLock.request('screen') } catch { /* לא קריטי */ }
  }, [])

  // טיימר + מד עוצמה
  useEffect(() => {
    if (state !== 'recording' && state !== 'paused') return
    const buf = new Uint8Array(1024)
    const id = window.setInterval(() => {
      const c = clock.current
      setElapsedMs(c.accumulated + (c.since ? Date.now() - c.since : 0))
      const analyser = live.current?.analyser
      if (!analyser || state === 'paused') { setLevel(0); return }
      analyser.getByteTimeDomainData(buf)
      let sum = 0
      for (const v of buf) sum += ((v - 128) / 128) ** 2
      setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 4))
    }, 200)
    return () => window.clearInterval(id)
  }, [state])

  // מסך דולק + אזהרה לפני סגירת הדף בזמן הקלטה
  useEffect(() => {
    if (state !== 'recording' && state !== 'paused') return
    const onVisible = () => { if (document.visibilityState === 'visible') void requestWakeLock() }
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('beforeunload', onUnload)
    }
  }, [state, requestWakeLock])

  // יציאה מהדף באמצע: עוצרים, והגיבוי המקומי נשאר לשחזור
  useEffect(() => () => {
    const l = live.current
    if (l && l.recorder.state !== 'inactive') { l.recorder.ondataavailable = null; l.recorder.onstop = null; l.recorder.stop() }
    release()
  }, [release])

  async function start(source: RecorderSource) {
    if (state !== 'idle') return
    setError(''); setNotice(''); setBackupFailed(false); setElapsedMs(0)
    const format = pickRecordingFormat(m => MediaRecorder.isTypeSupported(m))
    if (!format) { setError('הדפדפן הזה אינו תומך בהקלטה. אפשר להקליט במכשיר ולהעלות קובץ.'); return }
    setState('starting')
    const streams: MediaStream[] = []
    // נוצר בתוך הלחיצה עצמה: Safari משאיר AudioContext שנוצר אחרי await במצב מושהה, וההקלטה יוצאת שקטה.
    const ctx = new AudioContext()
    try {
      let display: MediaStream | null = null
      if (source === 'tab') {
        // Chrome מחייב וידאו בשיתוף; רק השמע מוקלט.
        display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
        streams.push(display)
        if (!display.getAudioTracks().length) {
          throw new Error('הלשונית שותפה בלי שמע. יש לבחור את לשונית השיחה ולסמן "שיתוף אודיו של הכרטיסייה".')
        }
      }
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } })
      streams.push(mic)

      await ctx.resume().catch(() => undefined)
      if (ctx.state !== 'running') throw new Error('הדפדפן לא אפשר להפעיל את השמע. לחצו שוב על "התחלת הקלטה".')
      const mix = ctx.createGain()
      const dest = ctx.createMediaStreamDestination()
      dest.channelCount = 1
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 1024
      ctx.createMediaStreamSource(mic).connect(mix)
      if (display) {
        ctx.createMediaStreamSource(new MediaStream(display.getAudioTracks())).connect(mix)
        display.getAudioTracks()[0].addEventListener('ended', () =>
          setNotice('שיתוף הלשונית הופסק — ההקלטה ממשיכה מהמיקרופון בלבד.'))
      }
      mix.connect(dest)
      mix.connect(analyser)

      const recorder = new MediaRecorder(dest.stream, { mimeType: format.mimeType, audioBitsPerSecond: RECORDING_BITS_PER_SECOND })
      const sessionId = crypto.randomUUID()
      const startedAt = new Date()
      const backedUp = await startSession({ id: sessionId, meetingId, mimeType: format.mimeType, extension: format.extension, startedAt: startedAt.toISOString() })
      if (!backedUp) setBackupFailed(true)
      live.current = { recorder, streams, ctx, analyser, chunks: [], sessionId, extension: format.extension, mimeType: format.mimeType, startedAt, wakeLock: null, flushTimer: 0 }
      // כתיבות הגיבוי בשרשרת, כדי שהמנות יישמרו בדיוק לפי הסדר
      let backup = Promise.resolve()
      recorder.ondataavailable = e => {
        if (!e.data.size || !live.current) return
        live.current.chunks.push(e.data)
        backup = backup.then(() => appendChunk(sessionId, e.data)).then(ok => { if (!ok) setBackupFailed(true) })
      }
      recorder.onerror = () => setError('ההקלטה נעצרה בגלל שגיאה בדפדפן. החלק שהוקלט נשמר בגיבוי המקומי.')
      // Safari מתעלם מ-timeslice; בקשת נתונים מפורשת שומרת מנה לגיבוי כל 5 שניות בכל הדפדפנים.
      recorder.start()
      live.current.flushTimer = window.setInterval(() => { if (recorder.state === 'recording') recorder.requestData() }, RECORDING_TIMESLICE_MS)
      clock.current = { accumulated: 0, since: Date.now() }
      setState('recording')
      void requestWakeLock()
    } catch (e) {
      streams.forEach(s => s.getTracks().forEach(t => t.stop()))
      if (!live.current) void ctx.close().catch(() => undefined)
      release()
      setError(e instanceof Error && /[א-ת]/.test(e.message) ? e.message : permissionMessage(e))
      setState('idle')
    }
  }

  function pause() {
    const l = live.current
    if (!l || l.recorder.state !== 'recording') return
    l.recorder.pause()
    clock.current = { accumulated: clock.current.accumulated + Date.now() - clock.current.since, since: 0 }
    setState('paused')
  }

  function resume() {
    const l = live.current
    if (!l || l.recorder.state !== 'paused') return
    l.recorder.resume()
    clock.current.since = Date.now()
    setState('recording')
  }

  function finish() {
    const l = live.current
    if (!l || l.recorder.state === 'inactive') return
    setState('finishing')
    l.recorder.onstop = () => {
      const file = new File(l.chunks, recordingFilename(l.extension, l.startedAt), { type: l.mimeType.split(';')[0] })
      release()
      setState('idle')
      setLevel(0)
      if (!file.size) { setError('לא נקלט שמע. בדקו את המיקרופון ונסו שוב.'); return }
      onRecordedRef.current(file, l.sessionId)
    }
    l.recorder.stop()
  }

  return { state, elapsedMs, level, notice, error, backupFailed, supported, tabSupported, start, pause, resume, finish }
}

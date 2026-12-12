import type { RecordingExtension } from './recordingFormat'

/**
 * גיבוי מקומי של הקלטה בזמן אמת: כל מנה נשמרת ב-IndexedDB, כך שסגירת לשונית או קריסה
 * לא מאבדות את הפגישה. אם IndexedDB חסום (גלישה פרטית וכו') ההקלטה ממשיכה בלי גיבוי.
 */
export type RecordingSession = {
  id: string
  meetingId: string
  mimeType: string
  extension: RecordingExtension
  startedAt: string
}

const DB = 'st-recordings', SESSIONS = 'sessions', CHUNKS = 'chunks'
let dbPromise: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      db.createObjectStore(SESSIONS, { keyPath: 'id' })
      db.createObjectStore(CHUNKS, { autoIncrement: true }).createIndex('session', 'session')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => { dbPromise = null; reject(req.error) }
  })
  return dbPromise
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function safe<T>(fallback: T, fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
  try { return await fn(await open()) } catch { return fallback }
}

export function startSession(session: RecordingSession): Promise<boolean> {
  return safe(false, async db => { await done(db.transaction(SESSIONS, 'readwrite').objectStore(SESSIONS).put(session)); return true })
}

/** נשמר כ-ArrayBuffer: Safari (ובמיוחד גלישה פרטית) לא תמיד מאפשר לשמור Blob ב-IndexedDB */
export async function appendChunk(sessionId: string, blob: Blob): Promise<boolean> {
  const bytes = await blob.arrayBuffer().catch(() => null)
  if (!bytes) return false
  return safe(false, async db => { await done(db.transaction(CHUNKS, 'readwrite').objectStore(CHUNKS).add({ session: sessionId, bytes })); return true })
}

export function pendingSessions(meetingId: string): Promise<RecordingSession[]> {
  return safe([], async db => {
    const all = await done(db.transaction(SESSIONS).objectStore(SESSIONS).getAll() as IDBRequest<RecordingSession[]>)
    return all.filter(s => s.meetingId === meetingId).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  })
}

/** מרכיב את הקובץ מכל המנות לפי סדר ההוספה (מפתח autoIncrement) */
export function sessionBlob(session: RecordingSession): Promise<Blob | null> {
  return safe(null, async db => {
    const rows = await done(db.transaction(CHUNKS).objectStore(CHUNKS).index('session').getAll(session.id) as IDBRequest<{ bytes: ArrayBuffer }[]>)
    return rows.length ? new Blob(rows.map(r => r.bytes), { type: session.mimeType }) : null
  })
}

export function deleteSession(sessionId: string): Promise<boolean> {
  return safe(false, async db => {
    const tx = db.transaction([SESSIONS, CHUNKS], 'readwrite')
    tx.objectStore(SESSIONS).delete(sessionId)
    const keys = await done(tx.objectStore(CHUNKS).index('session').getAllKeys(sessionId))
    for (const key of keys) tx.objectStore(CHUNKS).delete(key)
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error) })
    return true
  })
}

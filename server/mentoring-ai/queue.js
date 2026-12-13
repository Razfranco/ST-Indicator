import { randomUUID } from 'node:crypto';
import { serverEnv } from './env.js';
import { AiError, transcribeAudio, summarizeTranscript } from './openai.js';
import { splitForTranscription } from './audio.js';
import { MAX_RECORDING_BYTES, recordingPath } from './model.js';
export async function aiWorkerRpc(name, body, fetcher = fetch) {
    const e = serverEnv();
    if (!e.MENTORING_AI_WORKER_KEY || !e.BUSINESS_SUPABASE_URL || !e.BUSINESS_SUPABASE_ANON_KEY)
        throw Error('queue_unavailable');
    const r = await fetcher(e.BUSINESS_SUPABASE_URL + '/rest/v1/rpc/' + name, {
        method: 'POST', headers: { apikey: e.BUSINESS_SUPABASE_ANON_KEY, Authorization: 'Bearer ' + e.BUSINESS_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, p_key: e.MENTORING_AI_WORKER_KEY }), signal: AbortSignal.timeout(15000), cache: 'no-store',
    });
    if (!r.ok) {
        await r.body?.cancel();
        throw Error('queue_database_unavailable');
    }
    return r.status === 204 ? null : r.json();
}
export function safeRecordingUrl(url, path, bucket = 'mentoring-recordings') {
    const base = serverEnv().BUSINESS_SUPABASE_URL;
    try {
        const u = new URL(url), b = new URL(base);
        return u.protocol === 'https:' && u.origin === b.origin && !u.username && !u.password && !u.hash &&
            u.pathname === '/storage/v1/object/sign/' + bucket + '/' + path && u.searchParams.has('token');
    }
    catch {
        return false;
    }
}
export async function downloadRecording(url, path, audioBytes, bucket) {
    if (!safeRecordingUrl(url, path, bucket))
        throw new AiError('audio_invalid');
    const response = await fetch(url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (!response.ok) {
        await response.body?.cancel();
        throw new AiError('audio_invalid');
    }
    if (Number(response.headers.get('content-length')) > MAX_RECORDING_BYTES) {
        await response.body?.cancel();
        throw new AiError('audio_size');
    }
    const blob = await response.blob();
    if (!blob.size || blob.size !== audioBytes || blob.size > MAX_RECORDING_BYTES)
        throw new AiError('audio_size');
    return blob;
}
/** מקטעים במקביל (עד 4), ניסיון חוזר אחד לכל מקטע שנכשל בתקלה זמנית, חיבור לפי הסדר */
export async function transcribeParts(key, parts, transcribe = transcribeAudio, concurrency = 4) {
    const results = new Array(parts.length);
    let next = 0;
    async function worker() {
        while (next < parts.length) {
            const i = next++;
            const { audio, filename } = parts[i];
            try {
                results[i] = await transcribe(key, audio, filename, fetch, 160_000);
            }
            catch (e) {
                if (!(e instanceof AiError) || !['ai_unavailable', 'ai_limit'].includes(e.code))
                    throw e;
                results[i] = await transcribe(key, audio, filename, fetch, 160_000);
            }
        }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, parts.length) }, worker));
    const text = results.map((t) => t.trim()).filter(Boolean).join('\n');
    if (!text)
        throw new AiError('transcript_invalid');
    if (text.length > 180_000)
        throw new AiError('transcript_invalid');
    return text;
}
/**
 * מריץ שלבים ברצף באותה הפעלה (תמלול ואז סיכום) כל עוד לא עבר התקציב. אם נגמר התקציב
 * ונשארה עבודה — מעיר הפעלה חדשה (kick) במקום לחכות ל-Cron. סיכום לוקח עד ~230 שניות,
 * לכן שלב חדש מתחיל רק כשעברו פחות מ-budgetMs מתחילת ההפעלה (התקציב הכולל 300).
 */
export async function runPhases({ budgetMs = 60_000, phase = runBackgroundPhase, kick = null } = {}) {
    const started = Date.now();
    const done = [];
    for (;;) {
        const r = await phase();
        if (!r.processed)
            return { processed: done.length > 0, phases: done, kicked: false };
        done.push(r);
        if (Date.now() - started > budgetMs) {
            // ייתכן שנשאר שלב (למשל סיכום אחרי תמלול) — הפעלה חדשה תמשיך מיד
            const kicked = kick ? await kick().then(() => true, () => false) : false;
            return { processed: true, phases: done, kicked };
        }
    }
}
/** קריאה להפעלה חדשה של העובד (מאומתת ב-CRON_SECRET); העובד עונה מיד וממשיך ברקע */
export function selfKick(origin, fetcher = fetch) {
    const secret = serverEnv().CRON_SECRET;
    if (!secret || !origin)
        return null;
    return async () => {
        const r = await fetcher(origin + '/api/mentoring-ai-worker', { headers: { Authorization: 'Bearer ' + secret }, cache: 'no-store', signal: AbortSignal.timeout(10_000) });
        await r.body?.cancel();
    };
}
/** Exactly one leased phase per invocation: each fits the server's 300s budget. */
export async function runBackgroundPhase() {
    const key = serverEnv().OPENAI_API_KEY;
    if (!key)
        throw Error('queue_unavailable');
    const token = randomUUID();
    const claimed = await aiWorkerRpc('claim_mentoring_ai_job', { p_token: token });
    if (!claimed)
        return { processed: false };
    const run = claimed.run;
    const finish = (fields) => aiWorkerRpc('finish_mentoring_ai_job', { p_id: run.id, p_token: token, ...fields });
    try {
        let accepted;
        if (run.status === 'transcribing') {
            const path = recordingPath(run.meeting_id, run.id, run.filename);
            if (path !== run.recording_path)
                throw new AiError('audio_invalid');
            const blob = await downloadRecording(claimed.recordingUrl, path, run.audio_bytes);
            const parts = await splitForTranscription(blob, run.filename);
            const text = await transcribeParts(key, parts);
            accepted = await finish({ p_transcript: text });
        }
        else if (run.status === 'summarizing') {
            const result = await summarizeTranscript(key, run.transcript_text, run.instructions_snapshot, run.examples_snapshot, fetch, run.focus_snapshot ?? null);
            accepted = await finish({ p_summary: result.summary, p_usage: result.usage });
        }
        else
            throw new AiError('processing_failed');
        return { processed: true, accepted, phase: run.status };
    }
    catch (e) {
        await finish({ p_error: e instanceof AiError ? e.code : 'processing_failed' }).catch(() => undefined);
        return { processed: true, accepted: false, phase: run.status };
    }
}

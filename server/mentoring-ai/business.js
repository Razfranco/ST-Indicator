import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { mentoringClient, MentoringError } from './auth.js';
import { serverEnv } from './env.js';
import { backgroundRun } from './handler.js';
import { jsonError, jsonOk, readJson } from './http.js';
import { splitForTranscription } from './audio.js';
import { aiWorkerRpc, downloadRecording, transcribeParts } from './queue.js';
import { AiError, summarizeBusinessRecording, transcribeAudio } from './openai.js';

const bucket = 'business-meeting-recordings';
const action = z.discriminatedUnion('action', [
    z.object({ action: z.literal('enqueue'), id: z.uuid() }),
    z.object({ action: z.literal('kick') }),
]);

export async function POST(req) {
    try {
        const origin = new URL(req.url).origin;
        if (req.headers.get('origin') && req.headers.get('origin') !== origin)
            return jsonError(403, 'forbidden');
        const client = await mentoringClient(req, fetch, false, true);
        const env = serverEnv();
        if (!env.OPENAI_API_KEY || !env.MENTORING_AI_WORKER_KEY || !env.CRON_SECRET)
            return jsonError(503, 'not_configured');
        const body = await readJson(req, 4096);
        if (!body.ok)
            return jsonError(body.status, 'invalid');
        const input = action.safeParse(body.body);
        if (!input.success)
            return jsonError(422, 'invalid');
        if (input.data.action === 'enqueue') {
            const { id } = input.data;
            const [recording] = await client.db('business_meeting_recordings?id=eq.' + id + '&select=recording_path,status');
            if (!recording)
                return jsonError(404, 'not_found');
            if (recording.status === 'completed')
                return jsonOk({ queued: false });
            if (recording.status === 'uploaded' || recording.status === 'failed') {
                const signed = await client.signRecording(recording.recording_path, bucket);
                await client.db('rpc/enqueue_business_recording', {
                    method: 'POST', body: JSON.stringify({ p_id: id, p_url: signed }),
                });
            }
        }
        backgroundRun(origin, runBusinessRecordingPhase);
        return jsonOk({ queued: true });
    }
    catch (error) {
        return error instanceof MentoringError ? jsonError(error.status, error.code) : jsonError(503, 'unavailable');
    }
}

export async function runBusinessRecordingPhase() {
    const key = serverEnv().OPENAI_API_KEY;
    if (!key)
        throw new AiError('not_configured');
    const token = randomUUID();
    const recording = await aiWorkerRpc('claim_business_recording', { p_token: token });
    if (!recording)
        return { processed: false };
    const finish = (fields) => aiWorkerRpc('finish_business_recording', { p_id: recording.id, p_token: token, ...fields });
    try {
        if (recording.status === 'transcribing') {
            const blob = await downloadRecording(recording.recording_url, recording.recording_path, recording.audio_bytes, bucket);
            const parts = await splitForTranscription(blob, 'recording.' + recording.extension);
            const transcript = await transcribeParts(key, parts, (...args) =>
                transcribeAudio(...args, 'A business meeting in Hebrew or English. Preserve names and business terms as spoken.'));
            await finish({ p_transcript: transcript });
        }
        else {
            const { summary } = await summarizeBusinessRecording(key, recording);
            await finish({ p_summary: summary });
        }
    }
    catch (error) {
        await finish({ p_error: error instanceof AiError ? error.code : 'processing_failed' }).catch(() => undefined);
    }
    return { processed: true };
}

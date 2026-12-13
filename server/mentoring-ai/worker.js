import { timingSafeEqual } from 'node:crypto';
import { serverEnv } from './env.js';
import { jsonError, jsonOk } from './http.js';
import { backgroundRun } from './handler.js';
import { runBusinessRecordingPhase } from './business.js';
import { runBackgroundPhase } from './queue.js';
/**
 * מפעיל את עובד העיבוד (Cron או "kick" פנימי). עונה מיד והעבודה ממשיכה ברקע,
 * כך שהקורא לא מחזיק את ההפעלה פתוחה.
 */
export async function GET(req) {
    const secret = serverEnv().CRON_SECRET;
    const actual = Buffer.from(req.headers.get('authorization') ?? ''), expected = Buffer.from('Bearer ' + secret);
    if (!secret || actual.length !== expected.length || !timingSafeEqual(actual, expected))
        return jsonError(401, 'unauthorized');
    if (!serverEnv().OPENAI_API_KEY || !serverEnv().MENTORING_AI_WORKER_KEY)
        return jsonError(503, 'queue_unavailable');
    backgroundRun(new URL(req.url).origin, async () => {
        const mentoring = await runBackgroundPhase();
        if (mentoring.processed)
            return mentoring;
        return runBusinessRecordingPhase();
    });
    return jsonOk({ started: true });
}

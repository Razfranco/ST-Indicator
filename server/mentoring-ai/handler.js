import { waitUntil } from "@vercel/functions";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { serverEnv } from "./env.js";
import { jsonError, jsonOk, readJson } from "./http.js";
import { runPhases, selfKick } from "./queue.js";
import { mentoringClient, MentoringError } from "./auth.js";
import { AiError, transcribeAudio, summarizeTranscript } from "./openai.js";
import { buildStudentProfile } from "./profile.js";
import { generateMentoringPdf } from "./pdf.js";
import { prepareTranscriptionAudio, compressionReady } from "./audio.js";
import { MAX_RECORDING_BYTES, recordingPath } from "./model.js";
/** מריץ את העובד ברקע אחרי התשובה, עם המשך אוטומטי בהפעלה חדשה כשנגמר התקציב */
export function backgroundRun(origin, phase) {
    const task = runPhases({ kick: selfKick(origin), phase }).catch(() => undefined);
    try {
        waitUntil(task);
    }
    catch {
        /* מחוץ ל-Vercel (בדיקות/פיתוח) — המשימה ממשיכה לרוץ בתהליך */
    }
    return task;
}
const input = z.discriminatedUnion("action", [
    z.object({
        action: z.literal("create"),
        id: z.uuid(),
        meetingId: z.uuid(),
        filename: z.string().min(1).max(240).optional(),
        bytes: z.number().int().positive().max(MAX_RECORDING_BYTES).optional(),
        fromTranscript: z.boolean(),
    }),
    z.object({ action: z.literal("process"), id: z.uuid() }),
    z.object({ action: z.literal("enqueue"), id: z.uuid() }),
    z.object({ action: z.literal("kick") }),
    z.object({ action: z.literal("profile"), studentId: z.uuid() }),
    z.object({ action: z.literal("review_profile"), id: z.uuid() }),
    z.object({ action: z.literal("document"), id: z.uuid() }),
    z.object({
        action: z.literal("review"),
        id: z.uuid(),
        text: z.string().trim().min(1).max(60000),
    }),
]);
export async function GET(req) {
    try {
        const client = await mentoringClient(req);
        await client.db("mentoring_ai_settings?id=eq.default&select=id");
        let backgroundReady = false;
        if (serverEnv().MENTORING_AI_WORKER_KEY) {
            try {
                backgroundReady = await client.db('rpc/mentoring_ai_queue_ready', { method: 'POST', body: '{}' });
            }
            catch { /* Migration not active yet: keep the existing flow. */ }
        }
        return jsonOk({
            backgroundReady,
            ready: !!serverEnv().OPENAI_API_KEY && await compressionReady(),
            maxBytes: MAX_RECORDING_BYTES,
        });
    }
    catch (e) {
        return jsonError(e instanceof MentoringError ? e.status : 503, e instanceof MentoringError ? e.code : "unavailable");
    }
}
export async function POST(req) {
    let fail;
    try {
        // אותו origin בלבד (הפלטפורמה קוראת ל-/api/mentoring-ai מאותו דומיין)
        const reqOrigin = new URL(req.url).origin;
        if (req.headers.get("origin") && req.headers.get("origin") !== reqOrigin)
            return jsonError(403, "forbidden");
        const c = await mentoringClient(req);
        const raw = await readJson(req, 250000);
        if (!raw.ok)
            return jsonError(raw.status, "invalid");
        const parsed = input.safeParse(raw.body);
        if (!parsed.success)
            return jsonError(422, "invalid");
        const v = parsed.data;
        const rpc = (name, body) => c.db("rpc/" + name, { method: "POST", body: JSON.stringify(body) });
        if (v.action === "kick") {
            // הפלטפורמה מעירה את העובד כשעיבוד ממתין — חלופה ל-Cron
            backgroundRun(reqOrigin);
            return jsonOk({ kicked: true });
        }
        if (v.action === "profile")
            return jsonOk(await buildStudentProfile(c, v.studentId));
        if (v.action === "review_profile") {
            const rows = await rpc("review_mentoring_student_profile", {
                p_id: v.id,
            });
            if (!rows?.[0])
                throw new MentoringError("not_found", 404);
            return jsonOk(rows[0]);
        }
        if (v.action === "document") {
            const { bytes, filename } = await prepareDocument(c, v.id);
            return new Response(new Uint8Array(bytes), {
                headers: {
                    "Content-Type": "application/pdf",
                    "Content-Disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(filename),
                    "Cache-Control": "no-store",
                },
            });
        }
        if (v.action === "review") {
            const runs = await c.db("meeting_ai_runs?id=eq." + v.id + "&select=summary");
            if (runs?.[0]?.summary?.sufficient_source === false)
                throw new MentoringError("source_review_required", 422);
            const rows = await rpc("review_mentoring_ai_run", {
                p_id: v.id,
                p_text: v.text,
            });
            if (!rows?.[0])
                throw new MentoringError("not_found", 404);
            let documentSaved = false;
            const reviews = await c.db("meeting_summary_reviews?run_id=eq." +
                v.id +
                "&order=reviewed_at.desc&limit=1&select=id");
            if (reviews?.[0])
                try {
                    await prepareDocument(c, reviews[0].id);
                    documentSaved = true;
                }
                catch { }
            return jsonOk({ ...rows[0], documentSaved });
        }
        const key = serverEnv().OPENAI_API_KEY;
        if (!key)
            throw new MentoringError("not_configured", 503);
        if (v.action === "create") {
            const meeting = await c.meeting(v.meetingId);
            if (meeting.archived_at)
                throw new MentoringError('meeting_archived', 409);
            if (!meeting.consent_given)
                throw new MentoringError("consent_required", 422);
            if (!v.fromTranscript && (!v.filename || !v.bytes))
                throw new MentoringError("audio_invalid", 422);
            if (!v.fromTranscript)
                recordingPath(v.meetingId, v.id, v.filename);
            const row = await rpc("create_mentoring_ai_run", {
                p_id: v.id,
                p_meeting: v.meetingId,
                p_filename: v.filename ?? null,
                p_bytes: v.bytes ?? null,
                p_from_transcript: v.fromTranscript,
            });
            return jsonOk(Array.isArray(row) ? row[0] : row);
        }
        const rows = await c.db("meeting_ai_runs?id=eq." + v.id + "&select=*");
        const existing = rows?.[0];
        if (!existing)
            throw new MentoringError("not_found", 404);
        const meeting = await c.meeting(existing.meeting_id);
        if (meeting.archived_at)
            throw new MentoringError('meeting_archived', 409);
        if (!meeting.consent_given)
            throw new MentoringError("consent_required", 422);
        if (existing.status === "completed")
            return jsonOk(existing);
        if (v.action === 'enqueue') {
            const recordingUrl = existing.transcript_text?.trim() ? null : await c.signRecording(recordingPath(existing.meeting_id, existing.id, existing.filename));
            const queued = await rpc('enqueue_mentoring_ai_job', { p_id: v.id, p_recording_url: recordingUrl });
            if (!queued?.[0])
                throw new MentoringError('not_found', 404);
            // A durable DB job exists BEFORE responding. Cron recovers a lost kick or invocation.
            backgroundRun(reqOrigin);
            return jsonOk(queued[0]);
        }
        if (existing.queued_at)
            throw new MentoringError('busy_or_limit', 409);
        const token = randomUUID();
        const claimed = await rpc("claim_mentoring_ai_run", {
            p_id: v.id,
            p_token: token,
        });
        const run = claimed?.[0];
        if (!run)
            throw new MentoringError("busy_or_limit", 409);
        const finish = (fields) => rpc("finish_mentoring_ai_run", { p_id: v.id, p_token: token, ...fields });
        let failureCode = "processing_failed";
        fail = () => finish({ p_error: failureCode });
        try {
            let finished;
            if (run.status === "transcribing") {
                if (run.recording_path !==
                    recordingPath(run.meeting_id, run.id, run.filename))
                    throw new AiError("audio_invalid");
                const audio = await c.download(run.recording_path);
                if (!audio.ok)
                    throw new AiError("audio_invalid");
                if (Number(audio.headers.get("content-length")) > MAX_RECORDING_BYTES) {
                    await audio.body?.cancel();
                    throw new AiError("audio_size");
                }
                const blob = await audio.blob();
                if (blob.size !== run.audio_bytes)
                    throw new AiError("audio_size");
                const prepared = await prepareTranscriptionAudio(blob, run.filename);
                const text = await transcribeAudio(key, prepared.audio, prepared.filename);
                finished = await finish({ p_transcript: text });
            }
            else {
                const result = await summarizeTranscript(key, run.transcript_text, run.instructions_snapshot, run.examples_snapshot, fetch, run.focus_snapshot ?? null);
                finished = await finish({
                    p_summary: result.summary,
                    p_usage: result.usage,
                });
            }
            fail = undefined;
            if (!finished?.[0])
                throw new MentoringError("stale_run", 409);
            return jsonOk(finished[0]);
        }
        catch (e) {
            failureCode = e instanceof AiError ? e.code : "processing_failed";
            throw e;
        }
    }
    catch (e) {
        if (fail)
            await fail().catch(() => undefined);
        return jsonError(e instanceof MentoringError
            ? e.status
            : e instanceof AiError
                ? 502
                : 503, e instanceof MentoringError || e instanceof AiError
            ? e.code
            : "unavailable");
    }
}
async function prepareDocument(c, reviewId) {
    const rpc = (name, body) => c.db("rpc/" + name, { method: "POST", body: JSON.stringify(body) });
    const rows = await c.db("meeting_summary_reviews?id=eq." + reviewId + "&select=*");
    const review = rows?.[0];
    if (!review)
        throw new MentoringError("not_found", 404);
    await c.meeting(review.meeting_id);
    const [run] = await c.db("meeting_ai_runs?id=eq." + review.run_id + "&select=summary");
    const [meeting] = await c.db("mentorship_meetings?id=eq." +
        review.meeting_id +
        "&select=student_id,starts_at,duration_minutes");
    const [student] = await c.db("students?id=eq." + meeting.student_id + "&select=display_name");
    const date = new Date(meeting.starts_at).toLocaleDateString("he-IL", {
        timeZone: "Asia/Jerusalem",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
    });
    let bytes;
    if (review.pdf_path) {
        const existing = await c.download(review.pdf_path, "mentoring-documents");
        if (!existing.ok)
            throw new MentoringError("document_unavailable", 503);
        bytes = new Uint8Array(await existing.arrayBuffer());
    }
    else {
        bytes = await generateMentoringPdf({
            name: student.display_name,
            date,
            duration: meeting.duration_minutes,
            body: review.reviewed_text,
            summary: run.summary,
        });
        const path = review.meeting_id + "/" + review.id + ".pdf";
        const uploaded = await c.uploadPdf(path, bytes);
        if (!uploaded.ok && uploaded.status !== 400 && uploaded.status !== 409)
            throw new MentoringError("document_unavailable", 503);
        if (!uploaded.ok) {
            // A concurrent export may have stored the same immutable review already.
            await rpc("attach_mentoring_pdf", { p_review: review.id });
            const existing = await c.download(path, "mentoring-documents");
            if (!existing.ok)
                throw new MentoringError("document_unavailable", 503);
            bytes = new Uint8Array(await existing.arrayBuffer());
        }
        else
            await rpc("attach_mentoring_pdf", { p_review: review.id });
    }
    const filename = "סיכום מפגש ליווי - " + student.display_name + " - " + date + ".pdf";
    return { bytes, filename };
}

import ffmpegPath from "ffmpeg-static";
import { execFile } from "node:child_process";
import { mkdtemp, writeFile, readFile, readdir, stat, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { AiError } from './openai.js';
import { MAX_AUDIO_BYTES, MAX_RECORDING_BYTES, audioExtension } from './model.js';
const execute = promisify(execFile);
export async function compressionReady() {
    if (!ffmpegPath)
        return false;
    try {
        await execute(ffmpegPath, ["-version"], { timeout: 3000, maxBuffer: 16000 });
        return true;
    }
    catch {
        return false;
    }
}
// The immutable original remains in private storage. Only this disposable,
// voice-focused copy is sent to the transcription provider. Never truncate.
export async function prepareTranscriptionAudio(audio, filename) {
    const ext = audioExtension(filename);
    if (!ext || !audio.size)
        throw new AiError("audio_invalid");
    if (audio.size > MAX_RECORDING_BYTES)
        throw new AiError("audio_size");
    if (audio.size <= MAX_AUDIO_BYTES)
        return { audio, filename };
    if (!ffmpegPath)
        throw new AiError("audio_invalid");
    const dir = await mkdtemp(join(tmpdir(), "mentoring-audio-"));
    try {
        const source = join(dir, "source." + ext);
        const target = join(dir, "transcription.mp3");
        await writeFile(source, Buffer.from(await audio.arrayBuffer()), { mode: 0o600 });
        await execute(ffmpegPath, [
            "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
            "-protocol_whitelist", "file,pipe", "-i", source,
            "-map", "0:a:0", "-vn", "-ac", "1", "-ar", "16000",
            "-c:a", "libmp3lame", "-b:a", "32k", "-map_metadata", "-1", target,
        ], { timeout: 45_000, killSignal: "SIGKILL", maxBuffer: 128_000 });
        const size = (await stat(target)).size;
        if (!size || size > MAX_AUDIO_BYTES)
            throw new AiError("audio_size");
        const bytes = await readFile(target);
        return { audio: new Blob([new Uint8Array(bytes)], { type: "audio/mpeg" }), filename: "transcription.mp3" };
    }
    catch (e) {
        if (e instanceof AiError)
            throw e;
        // Do not expose FFmpeg stderr (which can contain private metadata).
        throw new AiError("audio_invalid");
    }
    finally {
        await rm(dir, { recursive: true, force: true });
    }
}

/** אורך מקטע לתמלול מקבילי (שניות) */
export const SEGMENT_SECONDS = 600;

/**
 * מפצל את ההקלטה למקטעים של כ-10 דקות (מונו, 16kHz, MP3 32k) לתמלול מקבילי.
 * לא משמיט ולא מקצר שום חלק — רק חותך לפי זמן. כש-ffmpeg לא זמין חוזרים לקובץ אחד.
 */
export async function splitForTranscription(audio, filename, segmentSeconds = SEGMENT_SECONDS) {
    const ext = audioExtension(filename);
    if (!ext || !audio.size)
        throw new AiError("audio_invalid");
    if (audio.size > MAX_RECORDING_BYTES)
        throw new AiError("audio_size");
    if (!ffmpegPath)
        return [await prepareTranscriptionAudio(audio, filename)];
    const dir = await mkdtemp(join(tmpdir(), "mentoring-segments-"));
    try {
        const source = join(dir, "source." + ext);
        await writeFile(source, Buffer.from(await audio.arrayBuffer()), { mode: 0o600 });
        await execute(ffmpegPath, [
            "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
            "-protocol_whitelist", "file,pipe", "-i", source,
            "-map", "0:a:0", "-vn", "-ac", "1", "-ar", "16000",
            "-c:a", "libmp3lame", "-b:a", "32k", "-map_metadata", "-1",
            "-f", "segment", "-segment_time", String(segmentSeconds), "-reset_timestamps", "1",
            join(dir, "part-%03d.mp3"),
        ], { timeout: 150_000, killSignal: "SIGKILL", maxBuffer: 128_000 });
        const names = (await readdir(dir)).filter((n) => /^part-\d{3}\.mp3$/.test(n)).sort();
        if (!names.length)
            throw new AiError("audio_invalid");
        const parts = [];
        for (const name of names) {
            const bytes = await readFile(join(dir, name));
            if (!bytes.length || bytes.length > MAX_AUDIO_BYTES)
                throw new AiError("audio_size");
            parts.push({ audio: new Blob([new Uint8Array(bytes)], { type: "audio/mpeg" }), filename: name });
        }
        return parts;
    }
    catch (e) {
        if (e instanceof AiError)
            throw e;
        throw new AiError("audio_invalid");
    }
    finally {
        await rm(dir, { recursive: true, force: true });
    }
}

import { it, expect } from "vitest";
import { prepareTranscriptionAudio } from "../../server/mentoring-ai/audio.js";
import { MAX_AUDIO_BYTES, MAX_RECORDING_BYTES } from "../../server/mentoring-ai/model.js";
import ffmpegPath from "ffmpeg-static";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

it("keeps a supported small original unchanged", async () => {
  const audio = new Blob(["small"]);
  const r = await prepareTranscriptionAudio(audio, "original.m4a");
  expect(r.audio).toBe(audio);
  expect(r.filename).toBe("original.m4a");
});
it("rejects unsupported, empty and oversized originals", async () => {
  await expect(prepareTranscriptionAudio(new Blob(), "x.mp3")).rejects.toThrow("audio_invalid");
  await expect(prepareTranscriptionAudio(new Blob(["x"]), "x.txt")).rejects.toThrow("audio_invalid");
  await expect(prepareTranscriptionAudio(new Blob([new Uint8Array(MAX_RECORDING_BYTES + 1)]), "x.wav")).rejects.toThrow("audio_size");
});
it("compresses a complete 38-minute 36.48 MB recording without truncation", async () => {
  const seconds = 38 * 60, rate = 8000, length = seconds * rate * 2;
  const wav = Buffer.alloc(44 + length);
  wav.write("RIFF"); wav.writeUInt32LE(36 + length, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(length, 40);
  // Audible markers at both ends, with a long quiet middle.
  for (const start of [0, (seconds - 2) * rate])
    for (let i = 0; i < 2 * rate; i++) wav.writeInt16LE(Math.round(Math.sin(i * Math.PI / 8) * 8000), 44 + (start + i) * 2);
  const audio = new Blob([new Uint8Array(wav)], { type: "audio/wav" });
  const result = await prepareTranscriptionAudio(audio, "source.wav");
  expect(result.audio.size).toBeLessThanOrEqual(MAX_AUDIO_BYTES);
  expect(result.audio.size).toBeGreaterThan(9_000_000);
  expect(result.filename).toBe("transcription.mp3");
  expect(audio.size).toBe(36_480_044);
  const dir = await mkdtemp(join(tmpdir(), "mentoring-test-"));
  try {
    const path = join(dir, "compressed.mp3");
    await writeFile(path, Buffer.from(await result.audio.arrayBuffer()));
    const { stderr } = await promisify(execFile)(ffmpegPath!, ["-hide_banner", "-i", path, "-f", "null", "-"], { timeout: 45_000 });
    expect(stderr).toMatch(/Duration: 00:38:00/);
  } finally { await rm(dir, { recursive: true, force: true }); }
}, 60_000);
it("fails safely on malformed large audio instead of submitting it", async () => {
  await expect(prepareTranscriptionAudio(new Blob([new Uint8Array(MAX_AUDIO_BYTES + 1)]), "invalid.mp4")).rejects.toThrow("audio_invalid");
});

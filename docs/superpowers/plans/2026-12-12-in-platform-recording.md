# In-Platform Recording Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mentors record a meeting (mic, or Meet tab + mic) from the meeting page; the recording is backed up on-device and handed to the existing upload → queue flow on stop.

**Architecture:** Pure format helpers (testable in node) + IndexedDB chunk store + a React hook wrapping MediaRecorder/AudioContext + a UI component inside `MeetingAiPanel`. Server unchanged.

**Tech Stack:** React 19, TypeScript, MediaRecorder, Web Audio, IndexedDB, Screen Wake Lock, node:test.

**Spec:** `docs/superpowers/specs/2026-12-12-in-platform-recording-design.md`

## Global Constraints
- Audio: mono, `audioBitsPerSecond: 24000`, MediaRecorder timeslice 5000 ms.
- Output must be an extension the server accepts: `webm` (Chrome/Firefox) or `m4a` (Safari `audio/mp4`).
- Stored recording ≤ 50,000,000 bytes (existing limit); larger goes through existing `prepareRecording`.
- All user-facing copy in Hebrew. No new npm dependencies.

## Review Focus
- Permission denied / no mic → clear Hebrew error, state back to idle (Task 3 manual check).
- Tab shared without "share audio" ticked → reject with instruction to re-share with audio (Task 3).
- User stops screen-share from browser bar mid-meeting → recording continues on mic, notice shown (Task 3).
- Page reload mid-recording → pending session offered for recovery on next open of that meeting (Task 2 test of session listing by meeting).
- Unsupported browser (no MediaRecorder) → recorder hidden behind explanation; upload still works (Task 1 test: `pickRecordingFormat` returns null).

---

### Task 1: Format helpers
**Files:** Create `src/lib/recordingFormat.ts`; Test `tests/recordingFormat.test.mjs`
**Produces:** `pickRecordingFormat(isSupported: (mime: string) => boolean): { mimeType: string; extension: 'webm' | 'm4a' } | null`; `recordingFilename(ext, date: Date): string` → `הקלטה-YYYY-MM-DD-HHmm.<ext>`; `formatElapsed(ms: number): string` → `H:MM:SS`/`MM:SS`; `canCaptureTabAudio(nav): boolean`.
- [ ] Tests: prefers `audio/webm;codecs=opus`, falls back to `audio/mp4` (m4a), null when none; filename padding; `formatElapsed(3_723_000) === '1:02:03'`, `formatElapsed(65_000) === '01:05'`.
- [ ] Implement, run `node --experimental-strip-types --test tests/recordingFormat.test.mjs` → PASS.

### Task 2: On-device chunk store
**Files:** Create `src/lib/recordingStore.ts`
**Produces:** `startSession(meta: { id; meetingId; mimeType; extension; startedAt }): Promise<void>`, `appendChunk(id, blob): Promise<void>`, `pendingSessions(meetingId): Promise<SessionMeta[]>`, `sessionFile(id): Promise<File | null>`, `deleteSession(id): Promise<void>`. DB `st-recordings`, stores `sessions` (key id) and `chunks` (autoIncrement, index `session`). Every call wrapped so a missing/blocked IndexedDB degrades to no-backup, never throws into recording.
- [ ] Typecheck `npx tsc -b`.

### Task 3: Recorder hook + UI + panel integration
**Files:** Create `src/lib/useMeetingRecorder.ts`, `src/pages/mentoring/MeetingRecorder.tsx`; Modify `src/pages/mentoring/MeetingAiPanel.tsx`
**Consumes:** Tasks 1–2. **Produces:** `<MeetingRecorder meetingId disabled onRecorded={(file: File) => void} />`; `MeetingAiPanel.start(fromTranscript, recorded?: File)`.
- [ ] Hook: states `idle | starting | recording | paused | finishing`; source `mic | tab`; mixes tab + mic via `AudioContext` → `MediaStreamDestination`; level meter via `AnalyserNode`; wake lock re-acquired on `visibilitychange`; `beforeunload` warning while recording; stops all tracks on finish/unmount.
- [ ] UI: source choice (tab option only when `canCaptureTabAudio`), start / pause / resume / finish, timer, level bar, WhatsApp/iPhone limitation note, recovery banner for pending sessions.
- [ ] Panel: recorded file goes straight to `start(false, file)`; session deleted only after upload+enqueue succeeds.
- [ ] `npx tsc -b && npx oxlint src && npx vite build` → clean; manual check in Chrome (mic + tab) and Safari (mic).

### Task 4: Server handoff document
**Files:** Create `docs/mentoring-processing-handoff.md` — self-contained prompt for moving/accelerating the processing server.

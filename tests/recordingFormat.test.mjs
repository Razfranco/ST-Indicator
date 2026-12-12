import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pickRecordingFormat, recordingFilename, formatElapsed, canCaptureTabAudio } from '../src/lib/recordingFormat.ts'

test('prefers Opus WebM, falls back to MP4 audio as m4a, and reports no support', () => {
  assert.deepEqual(pickRecordingFormat(() => true), { mimeType: 'audio/webm;codecs=opus', extension: 'webm' })
  assert.deepEqual(pickRecordingFormat(m => m.startsWith('audio/mp4')), { mimeType: 'audio/mp4', extension: 'm4a' })
  assert.equal(pickRecordingFormat(() => false), null)
})

test('recording filename is dated, padded and uses a server-accepted extension', () => {
  assert.equal(recordingFilename('webm', new Date(2026, 0, 5, 9, 7)), 'הקלטה-2026-01-05-0907.webm')
  assert.match(recordingFilename('m4a', new Date()), /\.m4a$/)
})

test('elapsed time shows hours only when needed', () => {
  assert.equal(formatElapsed(65_000), '01:05')
  assert.equal(formatElapsed(3_723_000), '1:02:03')
  assert.equal(formatElapsed(0), '00:00')
})

test('tab audio capture is offered only on desktop browsers with getDisplayMedia', () => {
  const desktop = { mediaDevices: { getDisplayMedia() {} }, userAgent: 'Mozilla/5.0 (Macintosh) Chrome/131' }
  assert.equal(canCaptureTabAudio(desktop), true)
  assert.equal(canCaptureTabAudio({ ...desktop, userAgent: 'Mozilla/5.0 (iPhone) Safari' }), false)
  assert.equal(canCaptureTabAudio({ ...desktop, userAgent: 'Mozilla/5.0 (Macintosh) Version/18 Safari/605' }), false)
  assert.equal(canCaptureTabAudio({ mediaDevices: {}, userAgent: 'Chrome' }), false)
})

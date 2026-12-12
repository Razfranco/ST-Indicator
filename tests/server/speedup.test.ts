import { describe, expect, it, vi } from 'vitest'
import ffmpegPath from 'ffmpeg-static'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { splitForTranscription } from '../../server/mentoring-ai/audio.js'
import { transcribeParts, runPhases } from '../../server/mentoring-ai/queue.js'
import { AiError, focusMessage, summarizeTranscript } from '../../server/mentoring-ai/openai.js'

const run = promisify(execFile)

async function syntheticAudio(seconds: number) {
  const dir = await mkdtemp(join(tmpdir(), 'synthetic-'))
  const file = join(dir, 'meeting.mp3')
  await run(ffmpegPath!, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`, '-ac', '1', '-ar', '8000', '-b:a', '8k', file])
  const bytes = await readFile(file)
  await rm(dir, { recursive: true, force: true })
  return new Blob([new Uint8Array(bytes)], { type: 'audio/mpeg' })
}

async function durationOf(blob: Blob) {
  const dir = await mkdtemp(join(tmpdir(), 'probe-'))
  const file = join(dir, 'p.mp3')
  await writeFile(file, Buffer.from(await blob.arrayBuffer()))
  // ffmpeg מדפיס Duration ל-stderr; קוד יציאה 1 צפוי כשאין פלט
  const out = await run(ffmpegPath!, ['-hide_banner', '-i', file]).catch((e) => e)
  await rm(dir, { recursive: true, force: true })
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(String(out.stderr))
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : NaN
}

describe('splitForTranscription', () => {
  it('splits a long recording into ordered ~segment parts without losing audio', async () => {
    const audio = await syntheticAudio(150)
    const parts = await splitForTranscription(audio, 'meeting.mp3', 60)
    expect(parts.map((p) => p.filename)).toEqual(['part-000.mp3', 'part-001.mp3', 'part-002.mp3'])
    const durations = await Promise.all(parts.map((p) => durationOf(p.audio)))
    const total = durations.reduce((a, b) => a + b, 0)
    expect(total).toBeGreaterThan(149)
    expect(total).toBeLessThan(151.5)
  }, 60_000)

  it('keeps a short recording as one part', async () => {
    const parts = await splitForTranscription(await syntheticAudio(20), 'meeting.mp3', 60)
    expect(parts).toHaveLength(1)
  }, 30_000)

  it('rejects unsupported files before running ffmpeg', async () => {
    await expect(splitForTranscription(new Blob(['x']), 'notes.txt')).rejects.toMatchObject({ code: 'audio_invalid' })
  })
})

describe('transcribeParts', () => {
  const parts = ['a', 'b', 'c', 'd', 'e'].map((n) => ({ audio: new Blob([n]), filename: n + '.mp3' }))

  it('runs in parallel and joins results in recording order', async () => {
    let active = 0
    let peak = 0
    const t = vi.fn(async (_k: string, _a: Blob, name: string) => {
      active++
      peak = Math.max(peak, active)
      await new Promise((r) => setTimeout(r, name === 'a.mp3' ? 30 : 5))
      active--
      return 'text-' + name[0]
    })
    expect(await transcribeParts('key', parts, t, 4)).toBe('text-a\ntext-b\ntext-c\ntext-d\ntext-e')
    expect(peak).toBe(4)
  })

  it('retries a part once on a temporary provider error', async () => {
    let failed = false
    const t = vi.fn(async (_k: string, _a: Blob, name: string) => {
      if (name === 'c.mp3' && !failed) {
        failed = true
        throw new AiError('ai_unavailable')
      }
      return name[0]
    })
    expect(await transcribeParts('key', parts, t)).toBe('a\nb\nc\nd\ne')
    expect(t).toHaveBeenCalledTimes(6)
  })

  it('fails the whole transcript on a permanent error (never returns a partial transcript)', async () => {
    const t = vi.fn(async (_k: string, _a: Blob, name: string) => {
      if (name === 'b.mp3') throw new AiError('ai_key')
      return name[0]
    })
    await expect(transcribeParts('key', parts, t)).rejects.toMatchObject({ code: 'ai_key' })
  })
})

describe('runPhases', () => {
  it('chains transcription then summary in one invocation', async () => {
    const phase = vi.fn()
      .mockResolvedValueOnce({ processed: true, accepted: true, phase: 'transcribing' })
      .mockResolvedValueOnce({ processed: true, accepted: true, phase: 'summarizing' })
      .mockResolvedValueOnce({ processed: false })
    const r = await runPhases({ phase })
    expect(r.phases.map((p: { phase: string }) => p.phase)).toEqual(['transcribing', 'summarizing'])
    expect(r.kicked).toBe(false)
  })

  it('hands off to a fresh invocation when the time budget is used up', async () => {
    const phase = vi.fn().mockResolvedValue({ processed: true, accepted: true, phase: 'transcribing' })
    const kick = vi.fn().mockResolvedValue(undefined)
    const r = await runPhases({ phase, kick, budgetMs: -1 })
    expect(phase).toHaveBeenCalledTimes(1)
    expect(kick).toHaveBeenCalledTimes(1)
    expect(r.kicked).toBe(true)
  })
})

describe('summary focus', () => {
  it('sends the meeting focus as a separate binding developer message', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ status: 'incomplete' }))
    await summarizeTranscript('key', 'transcript', 'style', 'examples', fetcher, 'האם סוכם יעד חודשי?').catch(() => undefined)
    const body = JSON.parse(fetcher.mock.calls[0][1].body)
    const dev = body.input.filter((m: { role: string }) => m.role === 'developer')
    expect(dev).toHaveLength(2)
    expect(dev[1].content).toContain('האם סוכם יעד חודשי?')
    expect(dev[1].content).toContain('never invent')
  })

  it('adds nothing when the focus is empty', async () => {
    expect(focusMessage('   ')).toBeNull()
    expect(focusMessage(null)).toBeNull()
    const fetcher = vi.fn().mockResolvedValue(Response.json({ status: 'incomplete' }))
    await summarizeTranscript('key', 'transcript', 'style', 'examples', fetcher).catch(() => undefined)
    const body = JSON.parse(fetcher.mock.calls[0][1].body)
    expect(body.input.filter((m: { role: string }) => m.role === 'developer')).toHaveLength(1)
  })
})

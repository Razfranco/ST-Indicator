import { expect, test, vi } from 'vitest'
import { summarizeBusinessRecording } from '../../server/mentoring-ai/openai.js'

test('business summaries use the meeting purpose and focus with the business summary format', async () => {
  const summary = {
    overview: 'התקציב אושר',
    focus_points: [{ topic: 'התקציב', finding: 'אושר ללא שינוי' }],
    decisions: ['התקציב אושר'],
    action_items: [],
    open_questions: [],
  }
  const fetcher = vi.fn(async () => Response.json({
    status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify(summary) }] }],
  }))
  const recording = {
    title: 'ישיבת תכנון', purpose: 'קביעת תקציב', summary_focus: 'האם התקציב אושר?', transcript_text: 'התקציב אושר ללא שינוי.',
  }
  const result = await summarizeBusinessRecording('test-key', recording, fetcher)
  expect(result.summary).toEqual(summary)
  const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
  const body = JSON.parse(init.body as string)
  expect(body.store).toBe(false)
  expect(body.text.format.name).toBe('business_meeting_summary')
  expect(JSON.parse(body.input[0].content)).toEqual({
    title: recording.title,
    meeting_purpose: recording.purpose,
    requested_focus: recording.summary_focus,
    meeting_transcript: recording.transcript_text,
  })
})

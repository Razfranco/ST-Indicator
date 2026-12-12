import { beforeEach, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({
  db: vi.fn(),
  meeting: vi.fn(),
  download: vi.fn(),
  transcribe: vi.fn(),
  summarize: vi.fn(),
  auth: vi.fn(),
  sign: vi.fn(),
  after: vi.fn(),
}));
vi.mock("@vercel/functions", () => ({ waitUntil: m.after }));
vi.mock("../../server/mentoring-ai/queue.js", () => ({ runPhases: async () => ({ processed: false }), selfKick: () => null }));
vi.mock("../../server/mentoring-ai/auth.js", async () => {
  const real = await vi.importActual<typeof import("../../server/mentoring-ai/auth.js")>("../../server/mentoring-ai/auth.js");
  return { ...real, mentoringClient: m.auth };
});
vi.mock("../../server/mentoring-ai/openai.js", async () => {
  const real = await vi.importActual<typeof import("../../server/mentoring-ai/openai.js")>("../../server/mentoring-ai/openai.js");
  return {
    ...real,
    transcribeAudio: m.transcribe,
    summarizeTranscript: m.summarize,
  };
});
vi.mock("../../server/mentoring-ai/env.js", () => ({
  serverEnv: () => ({ OPENAI_API_KEY: "server-secret" }),
}));
import { POST } from "../../server/mentoring-ai/handler.js";
const id = "5f22b8b4-c35b-4fd0-864f-9d245b2ba524",
  meetingId = "3f22b8b4-c35b-4fd0-864f-9d245b2ba524";
const req = (body: unknown, origin = "https://st-indicator.vercel.app") =>
  new Request("https://st-indicator.vercel.app/api/mentoring-ai", {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      Authorization: "Bearer session",
    },
    body: JSON.stringify(body),
  });
beforeEach(() => {
  vi.clearAllMocks();
  m.auth.mockResolvedValue({
    db: m.db,
    meeting: m.meeting,
    download: m.download,
    signRecording: m.sign,
    userId: "mentor",
  });
  m.meeting.mockResolvedValue({ id: meetingId, consent_given: true });
});
it("denies foreign browser origins before authorization or model calls", async () => {
  const r = await POST(req({ action: "process", id }, "https://evil.test"));
  expect(r.status).toBe(403);
  expect(m.auth).not.toHaveBeenCalled();
});
it("checks saved consent before creating a billable run", async () => {
  m.meeting.mockResolvedValue({ id: meetingId, consent_given: false });
  const r = await POST(
    req({ action: "create", id, meetingId, fromTranscript: true }),
  );
  expect(r.status).toBe(422);
  expect(m.db).not.toHaveBeenCalled();
  expect(m.summarize).not.toHaveBeenCalled();
});
it("does not call OpenAI twice while another process holds the lease", async () => {
  m.db
    .mockResolvedValueOnce([
      { id, meeting_id: meetingId, status: "transcribing" },
    ])
    .mockResolvedValueOnce([]);
  const r = await POST(req({ action: "process", id }));
  expect(r.status).toBe(409);
  expect(m.transcribe).not.toHaveBeenCalled();
  expect(m.summarize).not.toHaveBeenCalled();
});
it("retries only summary when the transcript is already saved", async () => {
  const run = {
    id,
    meeting_id: meetingId,
    status: "failed",
    transcript_text: "saved transcript",
    instructions_snapshot: "style snapshot",
    examples_snapshot: "example snapshot",
  };
  const summary = {
    title: "Summary",
    summary: "Text",
    action_items: [],
    questions: [],
    snapshot: Array.from({ length: 4 }, () => ({
      label: "נושא",
      value: "תהליך",
    })),
    sections: [],
    insights: [],
    decisions: [],
    closing: "",
    review_notes: [],
    sufficient_source: true,
  };
  m.db
    .mockResolvedValueOnce([run])
    .mockResolvedValueOnce([{ ...run, status: "summarizing" }])
    .mockResolvedValueOnce([{ ...run, status: "completed", summary }]);
  m.summarize.mockResolvedValue({
    summary,
    usage: { input_tokens: 3, output_tokens: 4 },
  });
  const r = await POST(req({ action: "process", id }));
  expect(r.status).toBe(200);
  expect(m.transcribe).not.toHaveBeenCalled();
  expect(m.summarize).toHaveBeenCalledWith(
    "server-secret",
    "saved transcript",
    "style snapshot",
    "example snapshot",
    fetch,
    null,
  );
});
it("completed runs are read without another API charge", async () => {
  m.db.mockResolvedValueOnce([
    { id, meeting_id: meetingId, status: "completed" },
  ]);
  expect((await POST(req({ action: "process", id }))).status).toBe(200);
  expect(m.db).toHaveBeenCalledTimes(1);
  expect(m.summarize).not.toHaveBeenCalled();
});

it('queues saved transcript durably before scheduling a background kick', async () => {
 const run={id,meeting_id:meetingId,status:'transcribed',transcript_text:'saved text'};
 m.db.mockResolvedValueOnce([run]).mockResolvedValueOnce([{...run,queued_at:'now',queue_state:'waiting'}]);
 expect((await POST(req({action:'enqueue',id}))).status).toBe(200);
 expect(m.db).toHaveBeenLastCalledWith('rpc/enqueue_mentoring_ai_job', expect.objectContaining({body:JSON.stringify({p_id:id,p_recording_url:null})}));
 expect(m.sign).not.toHaveBeenCalled();expect(m.after).toHaveBeenCalledTimes(1);
 expect(m.transcribe).not.toHaveBeenCalled();expect(m.summarize).not.toHaveBeenCalled();
});
it('cannot enqueue a meeting after recording consent is revoked', async () => {
 m.meeting.mockResolvedValue({id:meetingId,consent_given:false});
 m.db.mockResolvedValueOnce([{id,meeting_id:meetingId,status:'uploaded'}]);
 expect((await POST(req({action:'enqueue',id}))).status).toBe(422);
 expect(m.sign).not.toHaveBeenCalled();expect(m.after).not.toHaveBeenCalled();
});
it('does not acknowledge a job when durable queue persistence fails', async () => {
 m.db.mockResolvedValueOnce([{id,meeting_id:meetingId,status:'transcribed',transcript_text:'text'}]).mockRejectedValueOnce(Error('db offline'));
 expect((await POST(req({action:'enqueue',id}))).status).toBe(503);
 expect(m.after).not.toHaveBeenCalled();
});
it('does not process or enqueue an archived meeting while retaining archive reading routes', async () => {
 m.meeting.mockResolvedValue({id:meetingId,consent_given:true,archived_at:'2026-11-05T11:00:00Z'});
 for(const action of ['create','process','enqueue']) {
  m.db.mockResolvedValue([{id,meeting_id:meetingId,status:'transcribed',transcript_text:'text'}]);
  const response=await POST(req(action==='create'?{action,id,meetingId,fromTranscript:true}:{action,id}));
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({error:'meeting_archived'});
 }
 expect(m.sign).not.toHaveBeenCalled();expect(m.transcribe).not.toHaveBeenCalled();expect(m.summarize).not.toHaveBeenCalled();expect(m.after).not.toHaveBeenCalled();
});
it('kick wakes the background worker for an authorized user only', async () => {
  const ok = await POST(req({ action: 'kick' }));
  expect(ok.status).toBe(200);
  expect(m.after).toHaveBeenCalledTimes(1);
  m.after.mockClear();
  const { MentoringError } = await vi.importActual<typeof import('../../server/mentoring-ai/auth.js')>('../../server/mentoring-ai/auth.js');
  m.auth.mockRejectedValueOnce(new MentoringError('unauthorized', 401));
  const denied = await POST(req({ action: 'kick' }));
  expect(denied.status).toBe(401);
  expect(m.after).not.toHaveBeenCalled();
});

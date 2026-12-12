import { beforeEach, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ transcribe: vi.fn(), summarize: vi.fn(), prepare: vi.fn() }));
vi.mock('../../server/mentoring-ai/env.js', () => ({serverEnv:()=>({OPENAI_API_KEY:'openai-secret',MENTORING_AI_WORKER_KEY:'worker-secret',BUSINESS_SUPABASE_URL:'https://db.example.test',BUSINESS_SUPABASE_ANON_KEY:'public'})}));
vi.mock('../../server/mentoring-ai/openai.js', async () => ({...await vi.importActual('../../server/mentoring-ai/openai.js'),transcribeAudio:m.transcribe,summarizeTranscript:m.summarize}));
vi.mock('../../server/mentoring-ai/audio.js',()=>({splitForTranscription:async(...a:unknown[])=>[await m.prepare(...a)]}));
import { runBackgroundPhase, safeRecordingUrl } from '../../server/mentoring-ai/queue.js';
import { GET } from '../../server/mentoring-ai/worker.js';
beforeEach(()=>{vi.clearAllMocks();vi.unstubAllGlobals();});
it('rejects unauthenticated cron calls before accessing queue or models',async()=>{
 const f=vi.fn();vi.stubGlobal('fetch',f);
 expect((await GET(new Request('https://site.test/api/internal/mentoring-ai-worker'))).status).toBe(401);
 expect(f).not.toHaveBeenCalled();
});
it('does nothing when no ready job is claimable',async()=>{
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json(null)));
 expect(await runBackgroundPhase()).toEqual({processed:false});
 expect(m.transcribe).not.toHaveBeenCalled();expect(m.summarize).not.toHaveBeenCalled();
});
it('resumes a saved transcript without downloading or retranscribing audio',async()=>{
 const run={id:'run',status:'summarizing',transcript_text:'saved full transcript',instructions_snapshot:'style',examples_snapshot:'handbook'};
 const f=vi.fn().mockResolvedValueOnce(Response.json({run,recordingUrl:null})).mockResolvedValueOnce(Response.json(true));vi.stubGlobal('fetch',f);
 m.summarize.mockResolvedValue({summary:{title:'draft'},usage:{input_tokens:1}});
 expect(await runBackgroundPhase()).toMatchObject({accepted:true,phase:'summarizing'});
 expect(m.transcribe).not.toHaveBeenCalled();
 expect(m.summarize).toHaveBeenCalledWith('openai-secret','saved full transcript','style','handbook',expect.any(Function),null);
 expect(f.mock.calls).toHaveLength(2);
 const saved=JSON.parse(f.mock.calls[1][1].body);expect(saved.p_summary).toEqual({title:'draft'});expect(saved.p_key).toBe('worker-secret');
});
it('never downloads an arbitrary URL and records a safe terminal input error',async()=>{
 const run={id:'run',meeting_id:'meeting',status:'transcribing',filename:'m.mp3',recording_path:'meeting/run/recording.mp3'};
 const f=vi.fn().mockResolvedValueOnce(Response.json({run,recordingUrl:'https://attacker.test/audio'})).mockResolvedValueOnce(Response.json(true));vi.stubGlobal('fetch',f);
 expect(await runBackgroundPhase()).toMatchObject({accepted:false});
 expect(f.mock.calls).toHaveLength(2);expect(m.transcribe).not.toHaveBeenCalled();
 expect(JSON.parse(f.mock.calls[1][1].body).p_error).toBe('audio_invalid');
});
it('only accepts a signed URL for the exact private recording on the configured database',()=>{
 const p='meeting/run/recording.mp3';
 expect(safeRecordingUrl('https://db.example.test/storage/v1/object/sign/mentoring-recordings/'+p+'?token=cap',p)).toBe(true);
 for(const u of ['https://db.example.test.attacker.test/storage/v1/object/sign/mentoring-recordings/'+p+'?token=x','https://u:p@db.example.test/storage/v1/object/sign/mentoring-recordings/'+p+'?token=x','https://db.example.test/storage/v1/object/public/mentoring-recordings/'+p,'https://db.example.test/storage/v1/object/sign/mentoring-recordings/other?token=x'])expect(safeRecordingUrl(u,p)).toBe(false);
});
it('records retryable provider errors without sending success notifications itself',async()=>{
 const f=vi.fn().mockResolvedValueOnce(Response.json({run:{id:'run',status:'summarizing',transcript_text:'saved'}})).mockResolvedValueOnce(Response.json(true));vi.stubGlobal('fetch',f);
 m.summarize.mockRejectedValue(new Error('provider secret details'));
 expect(await runBackgroundPhase()).toMatchObject({accepted:false});
 const saved=JSON.parse(f.mock.calls[1][1].body);expect(saved.p_error).toBe('processing_failed');expect(JSON.stringify(saved)).not.toContain('provider secret details');
});
it('checkpoints transcription as a separate background phase before summary processing',async()=>{
 const path='meeting/run/recording.mp3';
 const run={id:'run',meeting_id:'meeting',status:'transcribing',filename:'meeting.mp3',recording_path:path,audio_bytes:3};
 const f=vi.fn().mockResolvedValueOnce(Response.json({run,recordingUrl:'https://db.example.test/storage/v1/object/sign/mentoring-recordings/'+path+'?token=cap'})).mockResolvedValueOnce(new Response(new Uint8Array([1,2,3]),{headers:{'content-length':'3'}})).mockResolvedValueOnce(Response.json(true));
 vi.stubGlobal('fetch',f);m.prepare.mockResolvedValue({audio:new Blob(['voice']),filename:'voice.mp3'});m.transcribe.mockResolvedValue('complete saved transcript');
 expect(await runBackgroundPhase()).toMatchObject({accepted:true,phase:'transcribing'});
 expect(m.transcribe).toHaveBeenCalledWith('openai-secret',expect.any(Blob),'voice.mp3',f,160_000);
 expect(m.summarize).not.toHaveBeenCalled();
 expect(JSON.parse(f.mock.calls[2][1].body)).toMatchObject({p_transcript:'complete saved transcript'});
 expect(f.mock.calls[1][1].redirect).toBe('error');
});
it('rejects a recording that differs from the upload size before calling the paid model',async()=>{
 const path='meeting/run/recording.mp3';
 const run={id:'run',meeting_id:'meeting',status:'transcribing',filename:'meeting.mp3',recording_path:path,audio_bytes:4};
 const f=vi.fn().mockResolvedValueOnce(Response.json({run,recordingUrl:'https://db.example.test/storage/v1/object/sign/mentoring-recordings/'+path+'?token=cap'})).mockResolvedValueOnce(new Response(new Uint8Array([1,2,3]))).mockResolvedValueOnce(Response.json(true));
 vi.stubGlobal('fetch',f);
 expect(await runBackgroundPhase()).toMatchObject({accepted:false});expect(m.transcribe).not.toHaveBeenCalled();
 expect(JSON.parse(f.mock.calls[2][1].body).p_error).toBe('audio_size');
});

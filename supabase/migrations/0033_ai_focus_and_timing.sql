-- 0033: דגשי סיכום לכל עיבוד + חותמות זמן למדידת מהירות העיבוד
-- focus_snapshot: נשמר ברגע יצירת העיבוד מתוך mentorship_meetings.summary_focus,
--   כך ששינוי מאוחר של השדה לא משנה עיבוד שכבר רץ (כמו instructions_snapshot).
-- transcribed_at / summarized_at: מתעדכנים אוטומטית כשהסטטוס משתנה.
begin;

alter table public.meeting_ai_runs
  add column if not exists focus_snapshot text check (length(focus_snapshot) <= 4000),
  add column if not exists transcribed_at timestamptz,
  add column if not exists summarized_at timestamptz;

create or replace function public.meeting_ai_run_snapshot_focus()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select nullif(trim(m.summary_focus), '') into new.focus_snapshot
  from public.mentorship_meetings m where m.id = new.meeting_id;
  return new;
end $$;

drop trigger if exists meeting_ai_run_snapshot_focus on public.meeting_ai_runs;
create trigger meeting_ai_run_snapshot_focus
  before insert on public.meeting_ai_runs
  for each row execute function public.meeting_ai_run_snapshot_focus();

create or replace function public.meeting_ai_run_stamp_times()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.transcript_text is not null and old.transcript_text is null and new.transcribed_at is null then
    new.transcribed_at := now();
  end if;
  if new.status = 'completed' and old.status is distinct from 'completed' and new.summarized_at is null then
    new.summarized_at := now();
  end if;
  return new;
end $$;

drop trigger if exists meeting_ai_run_stamp_times on public.meeting_ai_runs;
create trigger meeting_ai_run_stamp_times
  before update on public.meeting_ai_runs
  for each row execute function public.meeting_ai_run_stamp_times();

revoke all on function public.meeting_ai_run_snapshot_focus(), public.meeting_ai_run_stamp_times() from public, anon, authenticated;

commit;

-- מדידה: זמני עיבוד של הריצות האחרונות (להרצה ידנית ב-SQL Editor)
-- select r.created_at, j.created_at as queued_at, r.transcribed_at, r.summarized_at,
--        r.transcribed_at - j.created_at as transcription, r.summarized_at - r.transcribed_at as summary,
--        r.summarized_at - j.created_at as total, r.audio_bytes
-- from meeting_ai_runs r left join mentoring_ai_jobs j on j.run_id = r.id
-- where r.status = 'completed' order by r.created_at desc limit 20;

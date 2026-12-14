begin;

-- Existing deployments can already have this column from worker provisioning.
alter table public.mentoring_ai_worker_key
  add column if not exists platform_key_hash text check (platform_key_hash ~ '^[0-9a-f]{64}$');

create table if not exists public.business_meeting_recordings (
  id uuid primary key,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  title text not null check (length(trim(title)) between 1 and 200),
  purpose text not null check (length(trim(purpose)) between 1 and 2000),
  summary_focus text not null check (length(trim(summary_focus)) between 1 and 4000),
  extension text not null check (extension in ('mp3','mp4','mpeg','mpga','m4a','wav','webm')),
  audio_bytes integer not null check (audio_bytes between 1 and 50000000),
  recording_path text not null unique,
  status text not null default 'uploaded' check (status in ('uploaded','waiting','transcribing','summarizing','completed','failed')),
  recording_url text,
  recording_url_expires_at timestamptz,
  lease_token uuid,
  locked_until timestamptz,
  transcription_attempts integer not null default 0,
  summary_attempts integer not null default 0,
  transcript_text text,
  summary jsonb,
  error_code text,
  completed_at timestamptz
);

create index if not exists business_meeting_recordings_owner on public.business_meeting_recordings (created_by, created_at desc);
create index if not exists business_meeting_recordings_queue on public.business_meeting_recordings (created_at)
  where status in ('waiting', 'transcribing', 'summarizing');

alter table public.business_meeting_recordings enable row level security;
revoke all on public.business_meeting_recordings from anon, authenticated;
grant select (id, created_at, title, purpose, summary_focus, recording_path, status, summary, error_code, completed_at)
  on public.business_meeting_recordings to authenticated;
drop policy if exists business_recordings_select on public.business_meeting_recordings;
create policy business_recordings_select on public.business_meeting_recordings for select to authenticated
  using (created_by = auth.uid() and public.is_business_admin());

insert into storage.buckets(id, name, public, file_size_limit)
values ('business-meeting-recordings', 'business-meeting-recordings', false, 50000000)
on conflict (id) do nothing;

create or replace function public.can_access_business_recording(p_path text, p_upload boolean)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_business_admin() and exists (
    select 1 from public.business_meeting_recordings r
    where r.created_by = auth.uid() and r.recording_path = p_path
      and (not p_upload or r.status = 'uploaded')
  )
$$;
revoke all on function public.can_access_business_recording(text, boolean) from public, anon;
grant execute on function public.can_access_business_recording(text, boolean) to authenticated;

drop policy if exists business_recording_object_upload on storage.objects;
create policy business_recording_object_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'business-meeting-recordings' and public.can_access_business_recording(name, true));
drop policy if exists business_recording_object_select on storage.objects;
create policy business_recording_object_select on storage.objects for select to authenticated
  using (bucket_id = 'business-meeting-recordings' and public.can_access_business_recording(name, false));

create or replace function public.create_business_recording(
  p_id uuid, p_title text, p_purpose text, p_focus text, p_extension text, p_bytes integer, p_consent boolean
) returns text language plpgsql security definer set search_path = public as $$
declare
  owner_id uuid := auth.uid();
  path text;
  existing public.business_meeting_recordings;
begin
  if owner_id is null or not public.is_business_admin() then raise exception 'not_found'; end if;
  if p_consent is distinct from true then raise exception 'consent_required'; end if;
  if p_id is null or p_extension is null or p_extension not in ('mp3','mp4','mpeg','mpga','m4a','wav','webm')
    or p_bytes is null or p_bytes not between 1 and 50000000 then raise exception 'audio_invalid'; end if;
  perform pg_advisory_xact_lock(hashtextextended(owner_id::text, 341));
  path := owner_id::text || '/' || p_id::text || '.' || p_extension;
  select * into existing from public.business_meeting_recordings where id = p_id;
  if found then
    if existing.created_by <> owner_id then raise exception 'not_found'; end if;
    if existing.recording_path <> path or existing.audio_bytes <> p_bytes then raise exception 'audio_invalid'; end if;
    if existing.status = 'uploaded' then
      update public.business_meeting_recordings set title = trim(p_title), purpose = trim(p_purpose), summary_focus = trim(p_focus)
        where id = p_id and status = 'uploaded';
    end if;
    return path;
  end if;
  if (select count(*) from public.business_meeting_recordings where created_by = owner_id and created_at >= now() - interval '24 hours') >= 20
    then raise exception 'daily_limit'; end if;
  insert into public.business_meeting_recordings(id, created_by, title, purpose, summary_focus, extension, audio_bytes, recording_path)
  values (p_id, owner_id, trim(p_title), trim(p_purpose), trim(p_focus), p_extension, p_bytes, path);
  return path;
end $$;

create or replace function public.enqueue_business_recording(p_id uuid, p_url text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.business_meeting_recordings;
begin
  if not public.is_business_admin() then raise exception 'not_found'; end if;
  select * into r from public.business_meeting_recordings where id = p_id and created_by = auth.uid() for update;
  if not found then raise exception 'not_found'; end if;
  if r.status in ('waiting','transcribing','summarizing','completed') then return; end if;
  if (r.transcript_text is null and r.transcription_attempts >= 3) or r.summary_attempts >= 3
    then raise exception 'daily_limit'; end if;
  if r.transcript_text is null and (
    p_url is null or length(p_url) > 10000 or
    p_url !~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/sign/business-meeting-recordings/' or
    strpos(p_url, '/' || r.recording_path || '?token=') = 0 or
    not exists(select 1 from storage.objects where bucket_id = 'business-meeting-recordings' and name = r.recording_path)
  ) then raise exception 'audio_invalid'; end if;
  update public.business_meeting_recordings
    set status = 'waiting', error_code = null,
        recording_url = case when r.transcript_text is null then p_url end,
        recording_url_expires_at = case when r.transcript_text is null then now() + interval '23 hours' end
    where id = p_id;
end $$;

-- A key provisioned for the legacy site does not grant access to business recordings.
create or replace function public.business_recording_worker_authorized(p_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select length(p_key) = 64 and exists (
    select 1 from public.mentoring_ai_worker_key
    where platform_key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
  )
$$;

create or replace function public.claim_business_recording(p_key text, p_token uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.business_meeting_recordings;
begin
  if not public.business_recording_worker_authorized(p_key) or p_key is null or p_token is null then raise exception 'unauthorized'; end if;
  update public.business_meeting_recordings b
    set status = 'failed', error_code = case when b.recording_url_expires_at <= now() then 'audio_invalid' else 'processing_failed' end,
        recording_url = null, recording_url_expires_at = null, lease_token = null, locked_until = null
    where b.status in ('waiting','transcribing','summarizing') and (b.locked_until is null or b.locked_until <= now())
      and (not exists(select 1 from public.profiles p where p.id = b.created_by and p.business_access)
        or (b.transcript_text is null and (coalesce(b.recording_url_expires_at <= now(), true) or b.transcription_attempts >= 3))
        or (b.transcript_text is not null and b.summary_attempts >= 3));
  select b.* into r from public.business_meeting_recordings b
    where b.status in ('waiting','transcribing','summarizing') and (b.locked_until is null or b.locked_until <= now())
      and exists(select 1 from public.profiles p where p.id = b.created_by and p.business_access)
    order by b.created_at, b.id for update skip locked limit 1;
  if not found then return null; end if;
  update public.business_meeting_recordings b
    set status = case when r.transcript_text is null then 'transcribing' else 'summarizing' end,
        lease_token = p_token, locked_until = now() + interval '6 minutes',
        transcription_attempts = b.transcription_attempts + (r.transcript_text is null)::integer,
        summary_attempts = b.summary_attempts + (r.transcript_text is not null)::integer
    where b.id = r.id returning b.* into r;
  return jsonb_build_object('id', r.id, 'status', r.status, 'title', r.title, 'purpose', r.purpose,
    'summary_focus', r.summary_focus, 'recording_path', r.recording_path, 'recording_url', r.recording_url,
    'extension', r.extension, 'audio_bytes', r.audio_bytes, 'transcript_text', r.transcript_text);
end $$;

create or replace function public.finish_business_recording(
  p_key text, p_id uuid, p_token uuid, p_transcript text default null, p_summary jsonb default null, p_error text default null
) returns boolean language plpgsql security definer set search_path = public as $$
declare r public.business_meeting_recordings;
begin
  if not public.business_recording_worker_authorized(p_key) or p_key is null then raise exception 'unauthorized'; end if;
  select * into r from public.business_meeting_recordings
    where id = p_id and lease_token = p_token and locked_until > now() for update;
  if not found or not exists(select 1 from public.profiles where id = r.created_by and business_access) then return false; end if;
  if p_error is not null then
    update public.business_meeting_recordings set status = 'failed', error_code = left(p_error, 100) where id = p_id;
  elsif r.status = 'transcribing' and length(trim(p_transcript)) between 1 and 180000 then
    update public.business_meeting_recordings set status = 'waiting', transcript_text = p_transcript where id = p_id;
  elsif r.status = 'summarizing' and jsonb_typeof(p_summary) = 'object' then
    update public.business_meeting_recordings set status = 'completed', summary = p_summary, completed_at = now() where id = p_id;
  else return false;
  end if;
  update public.business_meeting_recordings set lease_token = null, locked_until = null,
    recording_url = null, recording_url_expires_at = null where id = p_id;
  return true;
end $$;

revoke all on function public.create_business_recording(uuid,text,text,text,text,integer,boolean),
  public.enqueue_business_recording(uuid,text) from public, anon;
grant execute on function public.create_business_recording(uuid,text,text,text,text,integer,boolean),
  public.enqueue_business_recording(uuid,text) to authenticated;
revoke all on function public.business_recording_worker_authorized(text),
  public.claim_business_recording(text,uuid),
  public.finish_business_recording(text,uuid,uuid,text,jsonb,text) from public, anon, authenticated;
grant execute on function public.claim_business_recording(text,uuid),
  public.finish_business_recording(text,uuid,uuid,text,jsonb,text) to anon;

commit;

begin;

alter table public.leads
  add column if not exists crm_id text,
  add column if not exists crm_synced_at timestamptz,
  add column if not exists crm_status text,
  add column if not exists email text;
create unique index if not exists leads_crm_id_key on public.leads(crm_id);
create index if not exists leads_manual_phone_key on public.leads(public.person_phone_key(phone)) where crm_id is null;

create table if not exists public.crm_sync_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running','success','partial','failed')),
  added integer not null default 0,
  updated integer not null default 0,
  clients_linked integer not null default 0,
  clients_unmatched integer not null default 0,
  error_count integer not null default 0,
  error_code text,
  next_kind text check (next_kind in ('leads','clients')),
  next_page integer check (next_page > 0)
);
create index if not exists crm_sync_runs_started on public.crm_sync_runs(started_at desc);
alter table public.crm_sync_runs enable row level security;
drop policy if exists crm_sync_runs_business_read on public.crm_sync_runs;
create policy crm_sync_runs_business_read on public.crm_sync_runs for select to authenticated
  using (public.is_business_admin());
revoke all on public.crm_sync_runs from anon, authenticated;
grant select on public.crm_sync_runs to authenticated;
grant select, update on public.crm_sync_runs to service_role;

create table if not exists public.activeflow_clients (
  crm_id text primary key,
  person_id uuid references public.people(id) on delete set null,
  crm_status text,
  crm_source text,
  crm_synced_at timestamptz not null default now()
);
create index if not exists activeflow_clients_person on public.activeflow_clients(person_id);
alter table public.activeflow_clients enable row level security;
drop policy if exists activeflow_clients_business_read on public.activeflow_clients;
create policy activeflow_clients_business_read on public.activeflow_clients for select to authenticated
  using (public.is_business_admin());
revoke all on public.activeflow_clients from anon, authenticated;
grant select on public.activeflow_clients to authenticated;

create or replace function public.start_activeflow_sync()
returns uuid language plpgsql security definer set search_path = public as $$
declare run_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('activeflow-sync-run', 0));
  update public.crm_sync_runs set status = 'failed', finished_at = now(), error_count = 1, error_code = 'run_interrupted'
    where status = 'running' and started_at < now() - interval '6 minutes';
  if exists(select 1 from public.crm_sync_runs where status = 'running') then return null; end if;
  insert into public.crm_sync_runs default values returning id into run_id;
  return run_id;
end $$;

create or replace function public.upsert_activeflow_lead(
  p_crm_id text, p_full_name text, p_phone text, p_email text, p_source text, p_crm_status text
) returns text language plpgsql security definer set search_path = public as $$
declare
  phone_key text := public.person_phone_key(p_phone);
  candidates uuid[];
  saved public.leads;
  result text := 'updated';
begin
  if nullif(btrim(p_crm_id), '') is null or nullif(btrim(p_full_name), '') is null then raise exception 'invalid_record'; end if;
  perform pg_advisory_xact_lock(hashtextextended('activeflow-leads', 0));
  select * into saved from public.leads where crm_id = p_crm_id for update;
  if not found and phone_key is not null then
    select array_agg(id) into candidates from public.leads
      where crm_id is null and public.person_phone_key(phone) = phone_key;
    if cardinality(candidates) > 1 then raise exception 'ambiguous_manual_lead'; end if;
    if cardinality(candidates) = 1 then
      select * into saved from public.leads where id = candidates[1] and crm_id is null for update;
    end if;
  end if;
  if saved.id is null then
    insert into public.leads(full_name, phone, email, source, crm_id, crm_status, crm_synced_at)
      values (btrim(p_full_name), coalesce(nullif(btrim(p_phone), ''), ''), nullif(btrim(p_email), ''),
        coalesce(nullif(btrim(p_source), ''), 'ActiveFlow CRM'), p_crm_id, nullif(btrim(p_crm_status), ''), now())
      returning * into saved;
    result := 'added';
  else
    if (saved.crm_id, saved.full_name, saved.phone, saved.email, saved.source, saved.crm_status)
      is not distinct from (p_crm_id, btrim(p_full_name),
        coalesce(nullif(btrim(p_phone), ''), saved.phone), coalesce(nullif(btrim(p_email), ''), saved.email),
        coalesce(nullif(btrim(p_source), ''), saved.source), coalesce(nullif(btrim(p_crm_status), ''), saved.crm_status))
      then result := 'unchanged'; end if;
    update public.leads set full_name = btrim(p_full_name),
      phone = coalesce(nullif(btrim(p_phone), ''), phone),
      email = coalesce(nullif(btrim(p_email), ''), email),
      source = coalesce(nullif(btrim(p_source), ''), source),
      crm_status = coalesce(nullif(btrim(p_crm_status), ''), crm_status),
      crm_id = p_crm_id, crm_synced_at = now()
      where id = saved.id returning * into saved;
  end if;

  -- Reuse the person already linked to this lead, even if the CRM spells its name differently.
  -- Explicit link rejections and existing manual link decisions take precedence.
  insert into public.person_links(source_type,source_id,person_id,method,source_name,source_phone,source_email)
    select 'crm_lead', p_crm_id, l.person_id, 'auto', saved.full_name, saved.phone, saved.email
    from public.person_links l where l.source_type = 'lead' and l.source_id = saved.id::text
       and not exists(select 1 from public.person_link_rejections r
         where r.source_type = 'crm_lead' and r.source_id = p_crm_id and r.person_id = l.person_id)
    on conflict (source_type, source_id) do nothing;
  perform public.link_person_source('crm_lead', p_crm_id, saved.full_name, saved.phone, saved.email);
  return result;
end $$;

create or replace function public.upsert_activeflow_client(
  p_crm_id text, p_phone text, p_email text, p_source text, p_crm_status text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  incoming_phone text := public.person_phone_key(p_phone);
  incoming_email text := nullif(lower(btrim(p_email)), '');
  linked_person uuid;
  candidates uuid[];
begin
  if nullif(btrim(p_crm_id), '') is null then raise exception 'invalid_record'; end if;
  select array_agg(distinct l.person_id) into candidates
    from public.person_links l join public.people p on p.id = l.person_id
    where l.source_type in ('crm_lead','customer','website_order')
      and ((incoming_phone is not null and incoming_phone in (public.person_phone_key(l.source_phone), p.phone_key))
        or (incoming_email is not null and incoming_email in (lower(btrim(l.source_email)), lower(btrim(p.email)))));
  if cardinality(candidates) = 1 then linked_person := candidates[1]; end if;
  insert into public.activeflow_clients as existing(crm_id,person_id,crm_status,crm_source)
    values (p_crm_id, linked_person, nullif(btrim(p_crm_status), ''), nullif(btrim(p_source), ''))
    on conflict (crm_id) do update set
      person_id = coalesce(existing.person_id, excluded.person_id),
      crm_status = coalesce(excluded.crm_status, existing.crm_status),
      crm_source = coalesce(excluded.crm_source, existing.crm_source),
      crm_synced_at = now()
    returning person_id into linked_person;
  return linked_person;
end $$;

revoke all on function public.start_activeflow_sync(),
  public.upsert_activeflow_lead(text,text,text,text,text,text),
  public.upsert_activeflow_client(text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.start_activeflow_sync(),
  public.upsert_activeflow_lead(text,text,text,text,text,text),
  public.upsert_activeflow_client(text,text,text,text,text) to service_role;

create or replace function public.apply_activeflow_page(p_kind text, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
  outcome text;
  person uuid;
  added_count integer := 0;
  updated_count integer := 0;
  linked_count integer := 0;
  unmatched_count integer := 0;
  errors integer := 0;
begin
  if p_kind not in ('leads','clients') or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 200
    then raise exception 'invalid_batch'; end if;
  for item in select value from jsonb_array_elements(p_items) loop
    begin
      if p_kind = 'leads' then
        outcome := public.upsert_activeflow_lead(item->>'crm_id',item->>'full_name',item->>'phone',item->>'email',
          item->>'source',item->>'crm_status');
        added_count := added_count + (outcome = 'added')::integer;
        updated_count := updated_count + (outcome = 'updated')::integer;
      else
        person := public.upsert_activeflow_client(item->>'crm_id',item->>'phone',item->>'email',item->>'source',item->>'crm_status');
        linked_count := linked_count + (person is not null)::integer;
        unmatched_count := unmatched_count + (person is null)::integer;
      end if;
    exception when others then
      errors := errors + 1;
    end;
  end loop;
  return jsonb_build_object('added',added_count,'updated',updated_count,'clients_linked',linked_count,
    'clients_unmatched',unmatched_count,'error_count',errors);
end $$;
revoke all on function public.apply_activeflow_page(text,jsonb) from public, anon, authenticated;
grant execute on function public.apply_activeflow_page(text,jsonb) to service_role;

commit;

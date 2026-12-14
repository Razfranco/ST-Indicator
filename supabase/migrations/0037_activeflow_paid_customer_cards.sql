begin;

alter table public.activeflow_clients
  add column if not exists purchased_products text[] not null default '{}',
  add column if not exists paid_purchase_verified boolean not null default false;

alter table public.crm_sync_runs
  add column if not exists scope text not null default 'legacy_leads'
    check (scope in ('legacy_leads', 'paid_clients')),
  add column if not exists next_offset integer check (next_offset >= 0);

alter table public.person_links drop constraint if exists person_links_source_type_check;
alter table public.person_links add constraint person_links_source_type_check
  check (source_type in ('lead', 'customer', 'student', 'website_order', 'website_trial', 'crm_lead', 'crm_client'));

drop policy if exists course_cohorts_business_read on public.course_cohorts;
create policy course_cohorts_business_read on public.course_cohorts for select to authenticated
  using (public.is_business_admin());
drop policy if exists course_enrollments_business_read on public.course_enrollments;
create policy course_enrollments_business_read on public.course_enrollments for select to authenticated
  using (public.is_business_admin());

-- Installations without the optional journey migration have no manually recorded tracks.
create or replace function public.customer_card_tracks()
returns table(id uuid, person_id uuid, name text)
language plpgsql stable set search_path = public as $$
begin
  if public.is_business_admin() and to_regclass('public.customer_tracks') is not null
    and to_regclass('public.business_tracks') is not null then
    return query select t.id, t.person_id, b.name
      from public.customer_tracks t join public.business_tracks b on b.id = t.track_id;
  end if;
end $$;
revoke all on function public.customer_card_tracks() from public, anon;
grant execute on function public.customer_card_tracks() to authenticated;

create or replace function public.start_activeflow_client_sync()
returns uuid language plpgsql security definer set search_path = public as $$
declare run_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('activeflow-sync-run', 0));
  update public.crm_sync_runs
  set status = 'failed', finished_at = now(), error_count = 1, error_code = 'run_interrupted'
  where status = 'running' and started_at < now() - interval '6 minutes';
  if exists (select from public.crm_sync_runs where status = 'running') then return null; end if;
  insert into public.crm_sync_runs(scope) values ('paid_clients') returning id into run_id;
  return run_id;
end $$;

create or replace function public.apply_activeflow_paid_clients(p_clients jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  item record;
  person uuid;
  existing record;
  added integer := 0;
  updated integer := 0;
  linked integer := 0;
  new_profile integer := 0;
  provided_email text;
  by_email uuid[];
  products text[];
begin
  if jsonb_typeof(p_clients) is distinct from 'array' or jsonb_array_length(p_clients) > 25 then
    raise exception 'invalid_client_batch';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('activeflow-paid-client-write', 0));
  for item in
    select * from jsonb_to_recordset(p_clients) as i(
      crm_id text, full_name text, phone text, email text, source text, crm_status text, purchased_products text[]
    )
  loop
    if nullif(btrim(item.crm_id), '') is null or nullif(btrim(item.full_name), '') is null then
      raise exception 'invalid_client';
    end if;
    provided_email := nullif(lower(btrim(item.email)), '');
    products := array(select distinct btrim(product) from unnest(item.purchased_products) product
                      where nullif(btrim(product), '') is not null order by 1);
    if provided_email is not null
      and not exists (select from public.person_links where source_type = 'crm_client' and source_id = item.crm_id)
      and not exists (select from public.person_phone_candidates('crm_client', item.crm_id, public.person_phone_key(item.phone)))
    then
      select array_agg(p.id) into by_email from public.people p
      where (lower(btrim(p.email)) = provided_email or exists (
        select from public.person_links l where l.person_id = p.id and lower(btrim(l.source_email)) = provided_email
      )) and not exists (
        select from public.person_link_rejections r
        where r.source_type = 'crm_client' and r.source_id = item.crm_id and r.person_id = p.id
      );
      if cardinality(by_email) = 1 then
        insert into public.person_links(source_type, source_id, person_id, method, source_name, source_phone, source_email)
        values ('crm_client', item.crm_id, by_email[1], 'auto', item.full_name, item.phone, item.email)
        on conflict (source_type, source_id) do nothing;
      end if;
    end if;
    person := public.link_person_source('crm_client', item.crm_id, item.full_name, item.phone, item.email);

    select * into existing from public.activeflow_clients where crm_id = item.crm_id;
    if found and existing.paid_purchase_verified then
      products := array(select distinct product from unnest(existing.purchased_products || products) product order by 1);
    end if;
    if existing.crm_id is null or not existing.paid_purchase_verified then
      added := added + 1;
      if exists (select from public.person_links where source_type = 'crm_client' and source_id = item.crm_id and method = 'new')
        then new_profile := new_profile + 1;
        else linked := linked + 1;
      end if;
    elsif (existing.crm_status, existing.crm_source, existing.purchased_products)
      is distinct from (item.crm_status, item.source, products) then
      updated := updated + 1;
    end if;

    insert into public.activeflow_clients as c
      (crm_id, person_id, crm_status, crm_source, purchased_products, paid_purchase_verified)
    values (item.crm_id, person, item.crm_status, item.source, products, true)
    on conflict (crm_id) do update set person_id = excluded.person_id, crm_status = excluded.crm_status,
      crm_source = excluded.crm_source, purchased_products = excluded.purchased_products,
      paid_purchase_verified = true, crm_synced_at = now();
  end loop;
  return jsonb_build_object('added', added, 'updated', updated, 'clients_linked', linked,
    'clients_unmatched', new_profile, 'error_count', 0);
end $$;

revoke execute on function public.start_activeflow_sync(), public.apply_activeflow_page(text, jsonb),
  public.upsert_activeflow_lead(text, text, text, text, text, text),
  public.upsert_activeflow_client(text, text, text, text, text) from public, anon, authenticated, service_role;
revoke all on function public.start_activeflow_client_sync(), public.apply_activeflow_paid_clients(jsonb)
  from public, anon, authenticated;
grant execute on function public.start_activeflow_client_sync(), public.apply_activeflow_paid_clients(jsonb) to service_role;

commit;

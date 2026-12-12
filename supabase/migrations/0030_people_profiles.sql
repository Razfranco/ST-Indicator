-- ============================================================================
-- ST Indicator — פרופיל מאוחד לכל אדם ("כרטיס 360")
-- הרץ קובץ זה ב-Supabase Dashboard -> SQL Editor -> New query -> Run
-- (יש להריץ אחרי 0001–0029)
--
-- טבלאות המקור (לידים, לקוחות אינדיקטור, תלמידים, רכישות אתר) לא משתנות.
-- כל רשומת מקור מקושרת לאדם אחד דרך person_links.
-- שיוך אוטומטי: טלפון מנורמל זהה + שם פרטי זהה. טלפון זהה ושם שונה = הצעה בלבד.
-- שיוך שבוטל לא ייווצר שוב אוטומטית.
--
-- אחרי ההרצה, להריץ פעם אחת:  select public.run_initial_person_matching();
-- ============================================================================

create or replace function public.person_phone_key(p text)
returns text language sql immutable as $$
  select case
    when length(d) < 9 then null
    when d like '972%' then '0' || substr(d, 4)
    else d
  end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x
$$;

create or replace function public.person_first_name_key(p text)
returns text language sql immutable as $$
  select nullif(lower(split_part(btrim(regexp_replace(
    regexp_replace(regexp_replace(coalesce(p, ''), '[֑-ׇ]', '', 'g'), '["''׳״().,_-]', ' ', 'g'),
    '\s+', ' ', 'g')), ' ', 1)), '')
$$;

create table if not exists public.people (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  full_name text not null,
  first_name_key text,
  phone_key text,
  email text,
  notes text
);
create index if not exists people_phone_key_idx on public.people (phone_key);

create table if not exists public.person_links (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  source_type text not null check (source_type in ('lead', 'customer', 'student', 'website_order', 'website_trial', 'crm_lead')),
  source_id text not null,
  person_id uuid not null references public.people (id) on delete cascade,
  -- new = נוצר אדם חדש; auto = שויך אוטומטית לאדם קיים (לבדיקה); manual = שויך ידנית
  method text not null check (method in ('new', 'auto', 'manual')),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null,
  source_name text,
  source_phone text,
  source_email text,
  unique (source_type, source_id)
);
create index if not exists person_links_person_idx on public.person_links (person_id);
create index if not exists person_links_pending_idx on public.person_links (created_at) where method = 'auto' and reviewed_at is null;

create table if not exists public.person_link_rejections (
  source_type text not null,
  source_id text not null,
  person_id uuid not null references public.people (id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  primary key (source_type, source_id, person_id)
);

create table if not exists public.person_match_suggestions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  source_type text not null,
  source_id text not null,
  candidate_person_id uuid not null references public.people (id) on delete cascade,
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null,
  unique (source_type, source_id, candidate_person_id)
);

alter table public.people enable row level security;
alter table public.person_links enable row level security;
alter table public.person_link_rejections enable row level security;
alter table public.person_match_suggestions enable row level security;

drop policy if exists people_business on public.people;
create policy people_business on public.people for all using (public.is_business_admin()) with check (public.is_business_admin());
drop policy if exists person_links_business_read on public.person_links;
create policy person_links_business_read on public.person_links for select using (public.is_business_admin());
drop policy if exists person_link_rejections_business_read on public.person_link_rejections;
create policy person_link_rejections_business_read on public.person_link_rejections for select using (public.is_business_admin());
drop policy if exists person_match_suggestions_business_read on public.person_match_suggestions;
create policy person_match_suggestions_business_read on public.person_match_suggestions for select using (public.is_business_admin());
-- שינויים בקישורים — רק דרך הפונקציות למטה
revoke insert, update, delete on public.person_links, public.person_link_rejections, public.person_match_suggestions from anon, authenticated;
revoke all on public.people, public.person_links, public.person_link_rejections, public.person_match_suggestions from anon;

-- ----------------------------------------------------------------------------
-- מנוע השיוך
-- ----------------------------------------------------------------------------

/** אנשים שיש להם את מפתח הטלפון הזה (בפרופיל או באחת הרשומות המקושרות), בלי שיוכים שבוטלו */
create or replace function public.person_phone_candidates(p_type text, p_id text, p_phone_key text)
returns setof uuid language sql stable security definer set search_path = public as $$
  select distinct p.id from people p
  where p_phone_key is not null
    and (p.phone_key = p_phone_key
         or exists (select 1 from person_links l where l.person_id = p.id and person_phone_key(l.source_phone) = p_phone_key))
    and not exists (select 1 from person_link_rejections r where r.source_type = p_type and r.source_id = p_id and r.person_id = p.id)
$$;

create or replace function public.person_has_first_name(p_person uuid, p_first text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_first is not null and exists (
    select 1 from people p where p.id = p_person and p.first_name_key = p_first
    union all
    select 1 from person_links l where l.person_id = p_person and person_first_name_key(l.source_name) = p_first)
$$;

/**
 * מקשר רשומת מקור לאדם. רשומה שכבר מקושרת נשארת במקומה (רק הפרטים לתצוגה מתעדכנים).
 * מחזיר את מזהה האדם.
 */
create or replace function public.link_person_source(p_type text, p_id text, p_name text, p_phone text, p_email text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  existing uuid;
  phone_k text := person_phone_key(p_phone);
  first_k text := person_first_name_key(p_name);
  candidates uuid[];
  same_name uuid[];
  pid uuid;
begin
  select person_id into existing from person_links where source_type = p_type and source_id = p_id;
  if existing is not null then
    update person_links set source_name = p_name, source_phone = p_phone, source_email = p_email
      where source_type = p_type and source_id = p_id;
    return existing;
  end if;

  select array_agg(c) into candidates from person_phone_candidates(p_type, p_id, phone_k) c;
  select array_agg(c) into same_name from unnest(coalesce(candidates, '{}')) c where person_has_first_name(c, first_k);

  if cardinality(same_name) = 1 then
    insert into person_links (source_type, source_id, person_id, method, source_name, source_phone, source_email)
      values (p_type, p_id, same_name[1], 'auto', p_name, p_phone, p_email);
    update people set email = coalesce(email, nullif(btrim(p_email), '')) where id = same_name[1];
    return same_name[1];
  end if;

  insert into people (full_name, first_name_key, phone_key, email)
    values (coalesce(nullif(btrim(p_name), ''), 'ללא שם'), first_k, phone_k, nullif(btrim(p_email), ''))
    returning id into pid;
  insert into person_links (source_type, source_id, person_id, method, reviewed_at, source_name, source_phone, source_email)
    values (p_type, p_id, pid, 'new', now(), p_name, p_phone, p_email);
  -- אותו טלפון עם שם פרטי אחר (או כמה התאמות): הצעה להחלטת הבעלים, בלי שיוך
  insert into person_match_suggestions (source_type, source_id, candidate_person_id)
    select p_type, p_id, c from unnest(coalesce(candidates, '{}')) c
    on conflict do nothing;
  return pid;
end $$;

/** אדם שנשאר בלי רשומות נמחק (אין לו תוכן משלו מלבד הערות) */
create or replace function public.drop_person_if_empty(p_person uuid)
returns void language sql security definer set search_path = public as $$
  delete from people p where p.id = p_person and p.notes is null
    and not exists (select 1 from person_links l where l.person_id = p.id)
$$;

create or replace function public.person_link_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  j jsonb;
  old_person uuid;
  customer_person uuid;
begin
  if tg_op = 'DELETE' then
    delete from person_links where source_type = tg_argv[0] and source_id = old.id::text returning person_id into old_person;
    perform drop_person_if_empty(old_person);
    return old;
  end if;
  j := to_jsonb(new);
  -- תלמיד שכבר קושר ידנית ללקוח (students.customer_id) מצטרף לאותו אדם
  if tg_argv[0] = 'student' and j->>'customer_id' is not null
     and not exists (select 1 from person_links where source_type = 'student' and source_id = new.id::text) then
    select person_id into customer_person from person_links where source_type = 'customer' and source_id = j->>'customer_id';
    if customer_person is not null then
      insert into person_links (source_type, source_id, person_id, method, reviewed_at, source_name, source_phone)
        values ('student', new.id::text, customer_person, 'manual', now(), j->>'display_name', j->>'phone');
      return new;
    end if;
  end if;
  perform link_person_source(tg_argv[0], new.id::text, coalesce(j->>'full_name', j->>'display_name'), j->>'phone', j->>'email');
  return new;
end $$;

drop trigger if exists leads_person_link on public.leads;
create trigger leads_person_link after insert or update of full_name, phone on public.leads
  for each row execute function public.person_link_trigger('lead');
drop trigger if exists leads_person_unlink on public.leads;
create trigger leads_person_unlink after delete on public.leads
  for each row execute function public.person_link_trigger('lead');

drop trigger if exists customers_person_link on public.customers;
create trigger customers_person_link after insert or update of full_name, phone, email on public.customers
  for each row execute function public.person_link_trigger('customer');
drop trigger if exists customers_person_unlink on public.customers;
create trigger customers_person_unlink after delete on public.customers
  for each row execute function public.person_link_trigger('customer');

drop trigger if exists students_person_link on public.students;
create trigger students_person_link after insert or update of display_name, phone, customer_id on public.students
  for each row execute function public.person_link_trigger('student');
drop trigger if exists students_person_unlink on public.students;
create trigger students_person_unlink after delete on public.students
  for each row execute function public.person_link_trigger('student');

-- ----------------------------------------------------------------------------
-- פעולות הבעלים (מנהל עסקי בלבד)
-- ----------------------------------------------------------------------------

create or replace function public.require_business_admin()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_business_admin() then raise exception 'forbidden'; end if;
end $$;

create or replace function public.confirm_person_link(p_link uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_business_admin();
  update person_links set reviewed_at = now(), reviewed_by = auth.uid() where id = p_link;
end $$;

/** "בטל שיוך" / "הפרדה": הרשומה עוברת לאדם חדש משלה, והצמד נרשם כדי שלא ישויך שוב אוטומטית */
create or replace function public.reject_person_link(p_link uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare l person_links; pid uuid;
begin
  perform require_business_admin();
  select * into strict l from person_links where id = p_link;
  insert into person_link_rejections (source_type, source_id, person_id, created_by)
    values (l.source_type, l.source_id, l.person_id, auth.uid()) on conflict do nothing;
  delete from person_links where id = p_link;
  insert into people (full_name, first_name_key, phone_key, email)
    values (coalesce(nullif(btrim(l.source_name), ''), 'ללא שם'), person_first_name_key(l.source_name), person_phone_key(l.source_phone), nullif(btrim(l.source_email), ''))
    returning id into pid;
  insert into person_links (source_type, source_id, person_id, method, reviewed_at, reviewed_by, source_name, source_phone, source_email)
    values (l.source_type, l.source_id, pid, 'manual', now(), auth.uid(), l.source_name, l.source_phone, l.source_email);
  perform drop_person_if_empty(l.person_id);
  return pid;
end $$;

create or replace function public.link_person_manually(p_type text, p_id text, p_person uuid)
returns void language plpgsql security definer set search_path = public as $$
declare old_person uuid;
begin
  perform require_business_admin();
  if not exists (select 1 from people where id = p_person) then raise exception 'not_found'; end if;
  select person_id into old_person from person_links where source_type = p_type and source_id = p_id;
  if old_person is null then raise exception 'not_found'; end if;
  update person_links set person_id = p_person, method = 'manual', reviewed_at = now(), reviewed_by = auth.uid()
    where source_type = p_type and source_id = p_id;
  delete from person_link_rejections where source_type = p_type and source_id = p_id and person_id = p_person;
  update person_match_suggestions set resolved_at = now(), resolved_by = auth.uid()
    where source_type = p_type and source_id = p_id and resolved_at is null;
  if old_person <> p_person then perform drop_person_if_empty(old_person); end if;
end $$;

/** מאחד שני אנשים: כל הרשומות של p_drop עוברות ל-p_keep, ו-p_drop נמחק */
create or replace function public.merge_people(p_keep uuid, p_drop uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_business_admin();
  if p_keep = p_drop then return; end if;
  update person_links set person_id = p_keep, method = 'manual', reviewed_at = now(), reviewed_by = auth.uid() where person_id = p_drop;
  update people k set email = coalesce(k.email, d.email), notes = nullif(concat_ws(E'\n', k.notes, d.notes), '')
    from people d where k.id = p_keep and d.id = p_drop;
  delete from person_link_rejections r where r.person_id = p_drop;
  delete from person_match_suggestions s where s.candidate_person_id = p_drop;
  delete from people where id = p_drop;
end $$;

create or replace function public.resolve_person_suggestion(p_suggestion uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare s person_match_suggestions;
begin
  perform require_business_admin();
  select * into strict s from person_match_suggestions where id = p_suggestion;
  if p_accept then
    perform link_person_manually(s.source_type, s.source_id, s.candidate_person_id);
  else
    update person_match_suggestions set resolved_at = now(), resolved_by = auth.uid() where id = p_suggestion;
  end if;
end $$;

/** רכישות וניסיונות מהאתר (לא נמצאים במסד הזה): הפלטפורמה שולחת אותם בכל טעינה */
create or replace function public.link_website_records(p_records jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare r jsonb; n integer := 0;
begin
  perform require_business_admin();
  for r in select * from jsonb_array_elements(p_records) loop
    if r->>'type' not in ('website_order', 'website_trial') or coalesce(r->>'id', '') = '' then continue; end if;
    perform link_person_source(r->>'type', r->>'id', r->>'name', r->>'phone', r->>'email');
    n := n + 1;
  end loop;
  return n;
end $$;

/**
 * הרצה ראשונית על כל הרשומות הקיימות. מריצים פעם אחת מה-SQL Editor.
 * סדר: לקוחות, תלמידים, לידים — כך שהפרופיל נקרא לפי הרשומה האמינה ביותר.
 */
create or replace function public.run_initial_person_matching()
returns jsonb language plpgsql security definer set search_path = public as $$
declare before_links integer; before_auto integer; before_sugg integer; rec record;
begin
  select count(*) into before_links from person_links;
  select count(*) into before_auto from person_links where method = 'auto';
  select count(*) into before_sugg from person_match_suggestions;
  for rec in select id from customers order by created_at loop
    update customers set full_name = full_name where id = rec.id;
  end loop;
  for rec in select id from students order by created_at loop
    update students set display_name = display_name where id = rec.id;
  end loop;
  for rec in select id from leads order by created_at loop
    update leads set full_name = full_name where id = rec.id;
  end loop;
  return jsonb_build_object(
    'linked_records', (select count(*) from person_links) - before_links,
    'auto_links', (select count(*) from person_links where method = 'auto') - before_auto,
    'suggestions', (select count(*) from person_match_suggestions) - before_sugg,
    'people', (select count(*) from people));
end $$;
revoke all on function public.run_initial_person_matching() from public, anon, authenticated;

-- פונקציות פנימיות — לא נקראות ישירות מהדפדפן
revoke all on function public.link_person_source(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.drop_person_if_empty(uuid) from public, anon, authenticated;
revoke all on function public.person_phone_candidates(text, text, text) from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'person_links') then
    alter publication supabase_realtime add table public.person_links;
  end if;
end $$;

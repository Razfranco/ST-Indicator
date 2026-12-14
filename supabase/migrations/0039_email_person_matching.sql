-- שיוך כרטיסי לקוח גם לפי מייל.
-- סדר ההחלטה: טלפון + שם פרטי (כמו קודם) ← אחרת מייל זהה של אדם יחיד ← אחרת אדם חדש עם הצעות איחוד.
-- בטוח להרצה חוזרת.
begin;

create or replace function public.person_email_key(p_email text)
returns text language sql immutable set search_path = public as $$
  select nullif(lower(btrim(p_email)), '')
$$;

/** אנשים שיש להם את המייל הזה (בפרופיל או באחת הרשומות המקושרות), בלי שיוכים שבוטלו */
create or replace function public.person_email_candidates(p_type text, p_id text, p_email_key text)
returns setof uuid language sql stable security definer set search_path = public as $$
  select distinct p.id from people p
  where p_email_key is not null
    and (person_email_key(p.email) = p_email_key
         or exists (select 1 from person_links l where l.person_id = p.id and person_email_key(l.source_email) = p_email_key))
    and not exists (select 1 from person_link_rejections r where r.source_type = p_type and r.source_id = p_id and r.person_id = p.id)
$$;

create or replace function public.link_person_source(p_type text, p_id text, p_name text, p_phone text, p_email text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  existing uuid;
  phone_k text := person_phone_key(p_phone);
  first_k text := person_first_name_key(p_name);
  email_k text := person_email_key(p_email);
  candidates uuid[];
  same_name uuid[];
  by_email uuid[];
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

  select array_agg(c) into by_email from person_email_candidates(p_type, p_id, email_k) c;
  if cardinality(by_email) = 1 then
    insert into person_links (source_type, source_id, person_id, method, source_name, source_phone, source_email)
      values (p_type, p_id, by_email[1], 'auto', p_name, p_phone, p_email);
    update people set phone_key = coalesce(phone_key, phone_k) where id = by_email[1];
    return by_email[1];
  end if;

  insert into people (full_name, first_name_key, phone_key, email)
    values (coalesce(nullif(btrim(p_name), ''), 'ללא שם'), first_k, phone_k, nullif(btrim(p_email), ''))
    returning id into pid;
  insert into person_links (source_type, source_id, person_id, method, reviewed_at, source_name, source_phone, source_email)
    values (p_type, p_id, pid, 'new', now(), p_name, p_phone, p_email);
  -- אותו טלפון עם שם פרטי אחר, או מייל שמשותף לכמה אנשים: הצעה להחלטת הבעלים, בלי שיוך
  insert into person_match_suggestions (source_type, source_id, candidate_person_id)
    select p_type, p_id, c from unnest(coalesce(candidates, '{}') || coalesce(by_email, '{}')) c
    on conflict do nothing;
  return pid;
end $$;

revoke all on function public.person_email_key(text) from public, anon;
grant execute on function public.person_email_key(text) to authenticated;
revoke all on function public.person_email_candidates(text, text, text) from public, anon, authenticated;
revoke all on function public.link_person_source(text, text, text, text, text) from public, anon, authenticated;

-- כרטיסים קיימים עם אותו מייל: הצעת איחוד לרשומה של הכרטיס החדש יותר, בלי איחוד אוטומטי.
insert into public.person_match_suggestions (source_type, source_id, candidate_person_id)
  select l.source_type, l.source_id, older.id
  from public.person_links l
  join public.people mine on mine.id = l.person_id
  join public.people older on older.id <> mine.id
    and (older.created_at, older.id) < (mine.created_at, mine.id)
    and (public.person_email_key(older.email) = public.person_email_key(l.source_email)
         or exists (select 1 from public.person_links o where o.person_id = older.id
                    and public.person_email_key(o.source_email) = public.person_email_key(l.source_email)))
  where public.person_email_key(l.source_email) is not null
    and not exists (select 1 from public.person_link_rejections r
                    where r.source_type = l.source_type and r.source_id = l.source_id and r.person_id = older.id)
  on conflict do nothing;

commit;

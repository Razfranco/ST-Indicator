-- כרטיס לקוח: מסלולים שהלקוח לקח, שיעורי בית בקורסים הפרונטליים, וקריאה של נתוני הקורסים לבעלי גישה עסקית.
-- ניתן להרצה חוזרת. אין כאן שדות כספיים: התזרים לא משתנה.
begin;

-- קטלוג המסלולים שהעסק מציע (קורס, קורס + אינדיקטור, ליווי...). מנוהל על ידי הבעלים.
create table if not exists public.business_tracks (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null unique check (length(trim(name)) between 1 and 120),
  includes_indicator_trial boolean not null default false,
  active boolean not null default true,
  sort_order integer not null default 0
);

-- מסלול שלקוח לקח. הרחבה = מסלול שמצביע על מסלול קודם של אותו אדם.
create table if not exists public.customer_tracks (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  person_id uuid not null references public.people (id) on delete cascade,
  track_id uuid not null references public.business_tracks (id) on delete restrict,
  started_on date not null,
  upgraded_from uuid references public.customer_tracks (id) on delete set null,
  trial_outcome text check (trial_outcome in ('in_trial', 'purchased', 'not_purchased')),
  trial_outcome_on date,
  note text,
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);
create index if not exists customer_tracks_person_idx on public.customer_tracks (person_id, started_on);

-- נבדק בסוף הטרנזקציה, על המצב העדכני של השורה: כך איחוד פרופילים שמעביר שרשרת הרחבות שלמה לא נכשל באמצע
create or replace function public.customer_tracks_same_person()
returns trigger language plpgsql security definer set search_path = public as $$
declare cur record;
begin
  select id, person_id, upgraded_from into cur from customer_tracks where id = new.id;
  if found and cur.upgraded_from is not null and (cur.upgraded_from = cur.id or not exists (
    select 1 from customer_tracks t where t.id = cur.upgraded_from and t.person_id = cur.person_id
  )) then
    raise exception 'upgraded_from must be a track of the same person';
  end if;
  return null;
end $$;
drop trigger if exists customer_tracks_same_person on public.customer_tracks;
create constraint trigger customer_tracks_same_person after insert or update on public.customer_tracks
  deferrable initially deferred
  for each row execute function public.customer_tracks_same_person();

-- שיעורי בית: משימה למחזור, וסימון לכל משתתף. אין רשומה = טרם סומן.
create table if not exists public.course_assignments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  cohort_id uuid not null references public.course_cohorts (id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  due_on date,
  notes text,
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);
create index if not exists course_assignments_cohort_idx on public.course_assignments (cohort_id, due_on);

create table if not exists public.assignment_submissions (
  assignment_id uuid not null references public.course_assignments (id) on delete cascade,
  enrollment_id uuid not null references public.course_enrollments (id) on delete cascade,
  status text not null check (status in ('submitted', 'late', 'missing')),
  note text,
  updated_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (assignment_id, enrollment_id)
);
create index if not exists assignment_submissions_enrollment_idx on public.assignment_submissions (enrollment_id);

create or replace function public.assignment_submission_same_cohort()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from course_assignments a join course_enrollments e on e.cohort_id = a.cohort_id
                 where a.id = new.assignment_id and e.id = new.enrollment_id) then
    raise exception 'submission_cohort_mismatch: enrollment is not in the assignment cohort';
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists assignment_submission_same_cohort on public.assignment_submissions;
create trigger assignment_submission_same_cohort before insert or update on public.assignment_submissions
  for each row execute function public.assignment_submission_same_cohort();

create or replace function public.is_assignment_lecturer(p_assignment uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from course_assignments a where a.id = p_assignment and public.is_cohort_lecturer(a.cohort_id))
$$;
revoke all on function public.is_assignment_lecturer(uuid) from public, anon;
grant execute on function public.is_assignment_lecturer(uuid) to authenticated;

-- הרשאות
alter table public.business_tracks enable row level security;
alter table public.customer_tracks enable row level security;
alter table public.course_assignments enable row level security;
alter table public.assignment_submissions enable row level security;
revoke all on public.business_tracks, public.customer_tracks, public.course_assignments, public.assignment_submissions from anon;
grant select, insert, update, delete on public.business_tracks, public.customer_tracks, public.course_assignments, public.assignment_submissions to authenticated;

drop policy if exists business_tracks_business on public.business_tracks;
create policy business_tracks_business on public.business_tracks for all to authenticated
  using (public.is_business_admin() or public.is_admin()) with check (public.is_business_admin() or public.is_admin());
drop policy if exists customer_tracks_business on public.customer_tracks;
create policy customer_tracks_business on public.customer_tracks for all to authenticated
  using (public.is_business_admin() or public.is_admin()) with check (public.is_business_admin() or public.is_admin());

drop policy if exists course_assignments_admin on public.course_assignments;
create policy course_assignments_admin on public.course_assignments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists course_assignments_lecturer on public.course_assignments;
create policy course_assignments_lecturer on public.course_assignments for all to authenticated
  using (public.is_cohort_lecturer(cohort_id)) with check (public.is_cohort_lecturer(cohort_id));
drop policy if exists course_assignments_business_read on public.course_assignments;
create policy course_assignments_business_read on public.course_assignments for select to authenticated
  using (public.is_business_admin());

drop policy if exists assignment_submissions_admin on public.assignment_submissions;
create policy assignment_submissions_admin on public.assignment_submissions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists assignment_submissions_lecturer on public.assignment_submissions;
create policy assignment_submissions_lecturer on public.assignment_submissions for all to authenticated
  using (public.is_assignment_lecturer(assignment_id)) with check (public.is_assignment_lecturer(assignment_id));
drop policy if exists assignment_submissions_business_read on public.assignment_submissions;
create policy assignment_submissions_business_read on public.assignment_submissions for select to authenticated
  using (public.is_business_admin());

-- כרטיס הלקוח מציג נוכחות ומחזורים גם לבעלי גישה עסקית (קריאה בלבד)
drop policy if exists course_cohorts_business_read on public.course_cohorts;
create policy course_cohorts_business_read on public.course_cohorts for select to authenticated using (public.is_business_admin());
drop policy if exists course_enrollments_business_read on public.course_enrollments;
create policy course_enrollments_business_read on public.course_enrollments for select to authenticated using (public.is_business_admin());
drop policy if exists course_sessions_business_read on public.course_sessions;
create policy course_sessions_business_read on public.course_sessions for select to authenticated using (public.is_business_admin());
drop policy if exists session_attendance_business_read on public.session_attendance;
create policy session_attendance_business_read on public.session_attendance for select to authenticated using (public.is_business_admin());

-- מיזוג אנשים מעביר גם את המסלולים (שאר הגוף זהה ל-0030)
create or replace function public.merge_people(p_keep uuid, p_drop uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_business_admin();
  if p_keep = p_drop then return; end if;
  update person_links set person_id = p_keep, method = 'manual', reviewed_at = now(), reviewed_by = auth.uid() where person_id = p_drop;
  update customer_tracks set person_id = p_keep where person_id = p_drop;
  update people k set email = coalesce(k.email, d.email), notes = nullif(concat_ws(E'\n', k.notes, d.notes), '')
    from people d where k.id = p_keep and d.id = p_drop;
  delete from person_link_rejections r where r.person_id = p_drop;
  delete from person_match_suggestions s where s.candidate_person_id = p_drop;
  delete from people where id = p_drop;
end $$;

commit;

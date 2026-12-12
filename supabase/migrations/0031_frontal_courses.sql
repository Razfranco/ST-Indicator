-- ============================================================================
-- ST Indicator — קורסים פרונטליים: מחזורים, משתתפים, מפגשים ונוכחות
-- הרץ קובץ זה ב-Supabase Dashboard -> SQL Editor -> New query -> Run
-- (יש להריץ אחרי 0001–0030)
--
-- למעקב לקוחות ומנטורים בלבד — אין כאן שום נתון כספי, והתזרים לא מושפע.
-- המרצה של המחזור הוא המנטור האישי של המשתתפים בו.
-- ============================================================================

create table if not exists public.course_cohorts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  course_type text not null check (course_type in ('swing', 'day_trading')),
  name text not null,
  starts_on date not null,
  location text,
  lecturer_user_id uuid not null references auth.users (id),
  notes text
);
create index if not exists course_cohorts_lecturer_idx on public.course_cohorts (lecturer_user_id);

create table if not exists public.course_enrollments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  cohort_id uuid not null references public.course_cohorts (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  joined_on date not null default current_date,
  unique (cohort_id, student_id)
);
create index if not exists course_enrollments_student_idx on public.course_enrollments (student_id);

create table if not exists public.course_sessions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  cohort_id uuid not null references public.course_cohorts (id) on delete cascade,
  starts_at timestamptz not null,
  topic text,
  lecturer_user_id uuid not null references auth.users (id),
  notes text
);
create index if not exists course_sessions_cohort_idx on public.course_sessions (cohort_id, starts_at);

create table if not exists public.session_attendance (
  session_id uuid not null references public.course_sessions (id) on delete cascade,
  enrollment_id uuid not null references public.course_enrollments (id) on delete cascade,
  present boolean not null,
  note text,
  primary key (session_id, enrollment_id)
);

-- נוכחות רק של משתתף מאותו מחזור
create or replace function public.session_attendance_same_cohort()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from course_sessions s join course_enrollments e on e.cohort_id = s.cohort_id
                 where s.id = new.session_id and e.id = new.enrollment_id) then
    raise exception 'attendance_cohort_mismatch: enrollment is not in the session cohort';
  end if;
  return new;
end $$;
drop trigger if exists session_attendance_same_cohort on public.session_attendance;
create trigger session_attendance_same_cohort before insert or update on public.session_attendance
  for each row execute function public.session_attendance_same_cohort();

-- הצטרפות למחזור: אם לתלמיד אין מנטור פעיל, המרצה הופך למנטור האישי שלו.
-- אם כבר יש מנטור פעיל אחר — לא משנים; העברה היא החלטה של המנהל.
create or replace function public.course_enrollment_assign_lecturer()
returns trigger language plpgsql security definer set search_path = public as $$
declare lecturer uuid;
begin
  select lecturer_user_id into lecturer from course_cohorts where id = new.cohort_id;
  if not exists (select 1 from mentor_assignments a where a.student_id = new.student_id
                 and a.active and (a.valid_to is null or a.valid_to >= current_date)) then
    insert into mentor_assignments (student_id, mentor_user_id) values (new.student_id, lecturer);
  end if;
  return new;
end $$;
drop trigger if exists course_enrollment_assign_lecturer on public.course_enrollments;
create trigger course_enrollment_assign_lecturer after insert on public.course_enrollments
  for each row execute function public.course_enrollment_assign_lecturer();

create or replace function public.is_cohort_lecturer(p_cohort uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_mentor() and exists (select 1 from course_cohorts c where c.id = p_cohort and c.lecturer_user_id = auth.uid())
$$;

alter table public.course_cohorts enable row level security;
alter table public.course_enrollments enable row level security;
alter table public.course_sessions enable row level security;
alter table public.session_attendance enable row level security;
revoke all on public.course_cohorts, public.course_enrollments, public.course_sessions, public.session_attendance from anon;

drop policy if exists course_cohorts_admin on public.course_cohorts;
create policy course_cohorts_admin on public.course_cohorts for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists course_cohorts_lecturer_read on public.course_cohorts;
create policy course_cohorts_lecturer_read on public.course_cohorts for select using (public.is_cohort_lecturer(id));

drop policy if exists course_enrollments_admin on public.course_enrollments;
create policy course_enrollments_admin on public.course_enrollments for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists course_enrollments_lecturer_read on public.course_enrollments;
create policy course_enrollments_lecturer_read on public.course_enrollments for select using (public.is_cohort_lecturer(cohort_id));

drop policy if exists course_sessions_admin on public.course_sessions;
create policy course_sessions_admin on public.course_sessions for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists course_sessions_lecturer on public.course_sessions;
create policy course_sessions_lecturer on public.course_sessions for all
  using (public.is_cohort_lecturer(cohort_id))
  with check (public.is_cohort_lecturer(cohort_id) and lecturer_user_id = auth.uid());

drop policy if exists session_attendance_admin on public.session_attendance;
create policy session_attendance_admin on public.session_attendance for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists session_attendance_lecturer on public.session_attendance;
create policy session_attendance_lecturer on public.session_attendance for all
  using (exists (select 1 from course_sessions s where s.id = session_id and public.is_cohort_lecturer(s.cohort_id)))
  with check (exists (select 1 from course_sessions s where s.id = session_id and public.is_cohort_lecturer(s.cohort_id)));

do $$
declare t text;
begin
  foreach t in array array['course_cohorts', 'course_enrollments', 'course_sessions', 'session_attendance'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

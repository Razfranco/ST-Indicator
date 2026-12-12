-- ============================================================================
-- ST Indicator — מנטור רואה רק את התלמידים המשויכים אליו כעת, העברת תלמיד בין מרצים,
-- ושדה "מה חשוב שיופיע בסיכום" לכל פגישה.
-- הרץ קובץ זה ב-Supabase Dashboard -> SQL Editor -> New query -> Run
-- (יש להריץ אחרי 0001–0031)
--
-- שינוי התנהגות: עד עכשיו מנטור ראה פגישות שהוא עצמו קיים (גם של תלמיד שכבר לא שלו).
-- מעכשיו: מנטור רואה את כל הפגישות של התלמידים המשויכים אליו כרגע — כולל פגישות
-- עם מנטור קודם — ולא רואה כלום על תלמיד שהועבר ממנו.
-- ============================================================================

alter table public.mentorship_meetings
  add column if not exists summary_focus text check (summary_focus is null or length(summary_focus) <= 4000);

/** שיוך פעיל: active, ותאריך הסיום (אם יש) לא עבר */
create or replace function public.mentor_active_for(p_user uuid, p_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from mentor_assignments a
    where a.student_id = p_student and a.mentor_user_id = p_user
      and a.active and (a.valid_to is null or a.valid_to >= current_date))
$$;

create or replace function public.mentor_has_active_student(p_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_mentor() and public.mentor_active_for(auth.uid(), p_student)
$$;

-- students
drop policy if exists "students_mentor_assigned_only" on public.students;
create policy "students_mentor_assigned_only" on public.students for select
  using (public.mentor_has_active_student(id));

-- mentorship_meetings: קריאה של כל פגישות התלמיד; כתיבה רק לפגישות שהמנטור עצמו מקיים
drop policy if exists "mentorship_meetings_mentor_own" on public.mentorship_meetings;
drop policy if exists mentorship_meetings_mentor_read on public.mentorship_meetings;
create policy mentorship_meetings_mentor_read on public.mentorship_meetings for select
  using (public.mentor_has_active_student(student_id));
drop policy if exists mentorship_meetings_mentor_insert on public.mentorship_meetings;
create policy mentorship_meetings_mentor_insert on public.mentorship_meetings for insert
  with check (public.mentor_has_active_student(student_id) and mentor_user_id = auth.uid());
drop policy if exists mentorship_meetings_mentor_update on public.mentorship_meetings;
create policy mentorship_meetings_mentor_update on public.mentorship_meetings for update
  using (public.mentor_has_active_student(student_id) and mentor_user_id = auth.uid())
  with check (public.mentor_has_active_student(student_id) and mentor_user_id = auth.uid());
drop policy if exists mentorship_meetings_mentor_delete on public.mentorship_meetings;
create policy mentorship_meetings_mentor_delete on public.mentorship_meetings for delete
  using (public.mentor_has_active_student(student_id) and mentor_user_id = auth.uid());

-- meeting_transcripts
drop policy if exists "meeting_transcripts_mentor_own" on public.meeting_transcripts;
create policy "meeting_transcripts_mentor_own" on public.meeting_transcripts for all
  using (exists (select 1 from public.mentorship_meetings m
                 where m.id = meeting_transcripts.meeting_id and public.mentor_has_active_student(m.student_id)))
  with check (exists (select 1 from public.mentorship_meetings m
                      where m.id = meeting_transcripts.meeting_id and public.mentor_has_active_student(m.student_id)));

-- פונקציות הגישה שמשמשות את התמלול, הסיכומים, ההקלטות והפרופילים
create or replace function public.can_access_mentoring_meeting(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from mentorship_meetings m join profiles p on p.id = auth.uid()
    where m.id = p_id and ((p.approved and p.role = 'admin') or (p.mentor_access and public.mentor_active_for(p.id, m.student_id))))
$$;

create or replace function public.can_manage_mentoring_student(p_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles p where p.id = auth.uid()
    and ((p.approved and p.role = 'admin') or (p.mentor_access and public.mentor_active_for(p.id, p_student))))
$$;

create or replace function public.mentoring_ai_creator_allowed(p_run uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from meeting_ai_runs r join mentorship_meetings m on m.id = r.meeting_id join profiles p on p.id = r.created_by
    where r.id = p_run and m.archived_at is null and m.consent_given
      and ((p.approved and p.role = 'admin') or (p.mentor_access and public.mentor_active_for(p.id, m.student_id))))
$$;

/**
 * העברת תלמיד למנטור/מרצה אחר. השיוך הקודם נסגר (ההיסטוריה נשמרת), החדש נפתח.
 * p_future_meetings: 'move' — פגישות עתידיות מתוכננות עוברות למנטור החדש; 'cancel' — מבוטלות.
 * ההשתתפות במחזור קורס לא משתנה.
 */
create or replace function public.transfer_student(p_student uuid, p_new_mentor uuid, p_future_meetings text)
returns integer language plpgsql security definer set search_path = public as $$
declare affected integer := 0;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_future_meetings not in ('move', 'cancel') then raise exception 'invalid_option'; end if;
  if not exists (select 1 from profiles where id = p_new_mentor and mentor_access) then raise exception 'not_a_mentor'; end if;
  if not exists (select 1 from students where id = p_student) then raise exception 'not_found'; end if;

  update mentor_assignments set active = false, valid_to = current_date
    where student_id = p_student and active and mentor_user_id <> p_new_mentor;
  if not public.mentor_active_for(p_new_mentor, p_student) then
    insert into mentor_assignments (student_id, mentor_user_id) values (p_student, p_new_mentor);
  end if;

  if p_future_meetings = 'move' then
    update mentorship_meetings set mentor_user_id = p_new_mentor
      where student_id = p_student and status = 'scheduled' and starts_at > now() and mentor_user_id <> p_new_mentor;
  else
    update mentorship_meetings set status = 'cancelled'
      where student_id = p_student and status = 'scheduled' and starts_at > now() and mentor_user_id <> p_new_mentor;
  end if;
  get diagnostics affected = row_count;
  return affected;
end $$;
revoke all on function public.transfer_student(uuid, uuid, text) from public, anon;
grant execute on function public.transfer_student(uuid, uuid, text) to authenticated;

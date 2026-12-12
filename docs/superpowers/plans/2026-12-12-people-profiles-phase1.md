# People Profiles & Frontal Courses — Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One profile per person across leads, indicator customers, mentoring students and website buyers, with audited auto-linking, manual linking, frontal course cohorts (lecturer = mentor), mentor-only access to their active students, and student transfers.

**Architecture:** Hub tables (`people`, `person_links`) beside the existing tables (approach A). Matching runs in Postgres (triggers + RPCs). Frontal courses are new tables tied to `students`. Mentor scope moves to *active* assignments via one helper function. UI: business "אנשים" pages, mentoring "קורסים" pages, transfer in assignments, summary-focus field on meetings.

**Tech Stack:** Supabase Postgres (RLS, plpgsql), React 19 + Vite + TS, node:test, PGlite (dev-only) for migration tests.

**Spec:** `docs/superpowers/specs/2026-12-12-business-profile-erp-design.md`

## Global Constraints
- Cashflow, customer billing and website-revenue code are untouched. Frontal courses have no money fields.
- Phone key: digits only; leading `972` → `0`. First-name key: first word of the name, niqqud and punctuation removed, lower-cased.
- Auto-link only when phone key AND first-name key match one existing person. Same phone + different first name → suggestion, never a link. A rejected (source, person) pair is never auto-linked again.
- Mentor sees only students with an *active* assignment (`active and (valid_to is null or valid_to >= current_date)`), and all meetings of those students. No access to business tables, people, CRM or payments. Enforced by RLS.
- New migrations: `0030_people_profiles.sql`, `0031_frontal_courses.sql`, `0032_active_mentor_scope_and_transfer.sql`. Each must apply on top of 0001–0029 and re-run safely (`if not exists` / `create or replace`).
- Hebrew RTL UI, existing components (`Section`, `Field`, `Card`, `Table`, `Badge`, `Button`).

## Review Focus
- Phone formats `050-123 4567`, `+972 50 1234567`, `972501234567`, empty/null phone → same key or no matching (Task 2 tests).
- Two people sharing a phone (parent/child) → suggestion, not merge (Task 2 test).
- Undo of an auto-link followed by an update of the same lead → stays unlinked from that person (Task 2 test).
- Mentor after transfer: old mentor loses the student and all their meetings, new mentor sees the old meetings (Task 4 test).
- Enrolling a student in a cohort whose lecturer is not their mentor → active assignment created to the lecturer only if the student has no active mentor; otherwise left for the admin to transfer (Task 3 test).

---

### Task 1: Migration test harness
**Files:** Create `tests/db/harness.mjs`, `tests/db/supabaseStubs.sql`, `tests/db/migrations.test.mjs`; Modify `package.json` (devDependency `@electric-sql/pglite`, script `test:db`).
**Produces:** `freshDb(): Promise<PGlite>` — stubs (`auth.users`, `auth.uid()` from `request.jwt.claim.sub`, roles `anon`/`authenticated`/`service_role`, `storage.buckets`/`storage.objects`, publication `supabase_realtime`) then every `supabase/migrations/*.sql` in order; `asUser(db, userId, fn)` runs `fn` inside `set local role authenticated` + jwt claim, rolled back.
- [ ] Test `all migrations apply in order` → PASS on 0001–0029 (stubs extended only as needed, never migrations edited).

### Task 2: People and linking (0030)
**Files:** Create `supabase/migrations/0030_people_profiles.sql`, `tests/db/people.test.mjs`.
**Produces (SQL):** tables `people`, `person_links(source_type, source_id, person_id, method 'auto'|'manual', reviewed_at)`, `person_link_rejections`, `person_match_suggestions`; functions `person_phone_key(text)`, `person_first_name_key(text)`, `link_person_source(p_type text, p_id text, p_name text, p_phone text, p_email text) returns uuid`, triggers on `leads`, `customers`, `students`; RPCs `confirm_person_link(uuid)`, `reject_person_link(uuid)`, `link_person_manually(p_type, p_id, p_person)`, `merge_people(p_keep, p_drop)`, `resolve_person_suggestion(uuid, p_accept boolean)`, `link_website_records(jsonb)`, `run_initial_person_matching() returns jsonb`. RLS: business admin only.
- [ ] Tests: key normalization cases; auto-link lead+customer; suggestion on different first name; rejection survives later update; manual link; merge moves links; initial matching summary counts; mentor (non-business) cannot select `people`.

### Task 3: Frontal courses (0031)
**Files:** Create `supabase/migrations/0031_frontal_courses.sql`, `tests/db/courses.test.mjs`.
**Produces:** `course_cohorts(course_type 'swing'|'day_trading', name, starts_on, location, lecturer_user_id)`, `course_enrollments(cohort_id, student_id, joined_at)`, `course_sessions(cohort_id, starts_at, topic, lecturer_user_id, notes)`, `session_attendance(session_id, enrollment_id, present)`; trigger creating an active assignment to the lecturer when the student has none; RLS admin all, mentor = own cohorts.
- [ ] Tests: enrollment creates assignment; existing other mentor is kept; mentor sees own cohorts only; mentor records attendance for own sessions only.

### Task 4: Active mentor scope, transfer, summary focus (0032)
**Files:** Create `supabase/migrations/0032_active_mentor_scope_and_transfer.sql`, `tests/db/mentorScope.test.mjs`; Modify `supabase/tests/independent_mentoring_access.sql` (new expectation: meeting of an actively assigned student is visible regardless of who held it).
**Produces:** `mentor_has_active_student(uuid)`; replaced policies on `students`, `mentorship_meetings`, `meeting_transcripts`, `mentoring_student_profiles`; replaced `can_access_mentoring_meeting`, `can_manage_mentoring_student`; RPC `transfer_student(p_student, p_new_mentor, p_future_meetings 'move'|'cancel')`; column `mentorship_meetings.summary_focus text`.
- [ ] Tests: transfer test from Review Focus; future meetings moved/cancelled; mentor cannot insert meeting for a non-assigned student.

### Task 5: People UI
**Files:** Create `src/types/people.types.ts`, `src/lib/usePeople.ts`, `src/pages/business/PeoplePage.tsx`, `src/pages/business/PersonPage.tsx`, `src/pages/business/LinkReviewPage.tsx`; Modify `src/App.tsx`, `src/components/BusinessLayout.tsx`, `src/components/NotificationsBell.tsx`, `src/types/database.types.ts`.
- [ ] Routes `/business/people`, `/business/people/:id`, `/business/people/review`. Profile tabs: ציר זמן, ליווי, קורסים ושיעורים (only when present), מנויים ותשלומים (customers + website orders only), שיוכים. Website orders/trials linked via `link_website_records` after `useWebsitePurchases` loads. Bell section "שיוכים לבדיקה".
- [ ] `tsc -b`, `oxlint`, `vite build` clean.

### Task 6: Courses, transfer and summary-focus UI
**Files:** Create `src/lib/useCourses.ts`, `src/pages/mentoring/CoursesPage.tsx`, `src/pages/mentoring/CohortPage.tsx`; Modify `src/pages/mentoring/AssignmentsPage.tsx` (transfer dialog), `src/pages/mentoring/MeetingFormPage.tsx` (summary focus field), `src/App.tsx`, mentoring nav.
- [ ] `tsc -b`, `oxlint`, `vite build`, `npm run test:unit`, `npm run test:db` clean.

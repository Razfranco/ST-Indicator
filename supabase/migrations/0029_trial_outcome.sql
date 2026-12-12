-- ============================================================================
-- ST Indicator — תוצאת תקופת ניסיון שפגה: "פג ורכש" / "פג ולא רכש"
-- הרץ קובץ זה ב-Supabase Dashboard -> SQL Editor -> New query -> Run
-- (יש להריץ אחרי 0001–0028)
-- ============================================================================

-- אנשי ניסיון שהוזנו ידנית (leads.status = 'trial_week')
alter table public.leads
  add column if not exists trial_outcome text
  check (trial_outcome in ('purchased', 'not_purchased'));

-- מימושי קופון מהאתר — הרשומה עצמה נשמרת באתר, כאן נשמרת רק התוצאה
create table if not exists public.website_trial_outcomes (
  trial_id uuid primary key,
  outcome text not null check (outcome in ('purchased', 'not_purchased')),
  updated_at timestamptz not null default now()
);

alter table public.website_trial_outcomes enable row level security;

drop policy if exists "website_trial_outcomes_business_admin_only" on public.website_trial_outcomes;
create policy "website_trial_outcomes_business_admin_only"
  on public.website_trial_outcomes for all
  using (public.is_business_admin())
  with check (public.is_business_admin());

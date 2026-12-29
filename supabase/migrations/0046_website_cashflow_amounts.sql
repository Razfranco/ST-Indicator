begin;

-- A single replacement gross amount per website order, in agorot.
create table if not exists public.website_cashflow_amounts (
  order_id uuid primary key,
  gross_cents integer not null check (gross_cents > 0)
);

alter table public.website_cashflow_amounts enable row level security;
revoke all on public.website_cashflow_amounts from public, anon, authenticated;
grant select, insert, delete on public.website_cashflow_amounts to authenticated;
grant update (gross_cents) on public.website_cashflow_amounts to authenticated;

drop policy if exists website_cashflow_amounts_business on public.website_cashflow_amounts;
create policy website_cashflow_amounts_business on public.website_cashflow_amounts
  for all to authenticated
  using (public.is_business_admin())
  with check (public.is_business_admin());

commit;

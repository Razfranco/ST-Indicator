begin;

alter table public.activeflow_clients
  add column if not exists crm_joined_on date,
  add column if not exists crm_joined_on_source text;

alter table public.activeflow_clients drop constraint if exists activeflow_clients_crm_joined_on_source_check;
alter table public.activeflow_clients add constraint activeflow_clients_crm_joined_on_source_check
  check (
    (crm_joined_on is null and crm_joined_on_source is null)
    or (crm_joined_on is not null and crm_joined_on_source is not null
        and crm_joined_on_source in ('acquisition_date', 'status_change', 'paid_sale_date'))
  );

create or replace function public.apply_activeflow_customer_dates(p_clients jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare counts jsonb;
begin
  counts := public.apply_activeflow_verified_clients(p_clients);
  with incoming as (
    select crm_id, crm_joined_on, crm_joined_on_source
    from jsonb_to_recordset(p_clients) as item(crm_id text, crm_joined_on date, crm_joined_on_source text)
    where crm_joined_on is not null
  )
  update public.activeflow_clients c
     set crm_joined_on = i.crm_joined_on,
         crm_joined_on_source = i.crm_joined_on_source
    from incoming i
   where c.crm_id = i.crm_id
     and (c.crm_joined_on is null
       or (c.crm_joined_on_source = 'paid_sale_date' and i.crm_joined_on_source <> 'paid_sale_date')
       or (c.crm_joined_on_source = 'acquisition_date' and i.crm_joined_on_source = 'status_change')
       or (c.crm_joined_on_source = i.crm_joined_on_source and i.crm_joined_on < c.crm_joined_on));
  return counts;
end $$;

revoke all on function public.apply_activeflow_customer_dates(jsonb) from public, anon, authenticated;
grant execute on function public.apply_activeflow_customer_dates(jsonb) to service_role;

insert into public.business_tracks (name)
values ('קורס סווינג פרונטלי'), ('קורס נוסטרו פרונטלי')
on conflict (name) do nothing;

commit;

-- Dropdown choices (owner, 2026-12-17): repeated answers become dropdowns. Admin only adds or
-- changes the lists; everyone signed in reads them. Every change is in the activity log.
-- First filled from answers already used in the org's sheets (values used at least twice;
-- exit and suspension reasons at least three times), so the lists start out familiar.
create table if not exists public.choices (
  id uuid primary key default gen_random_uuid(),
  list text not null check (list ~ '^[a-z_]{2,40}$'),
  value text not null check (length(trim(value)) between 1 and 200),
  sort int not null default 0,
  unique (list, value)
);
alter table public.choices enable row level security;
create policy choices_read on public.choices for select to authenticated using (app_private.is_member());
create policy choices_admin_ins on public.choices for insert to authenticated with check (app_private.is_admin());
create policy choices_admin_upd on public.choices for update to authenticated using (app_private.is_admin()) with check (app_private.is_admin());
create policy choices_admin_del on public.choices for delete to authenticated using (app_private.is_admin());
create trigger choices_audit after insert or update or delete on public.choices for each row execute function app_private.audit();

insert into public.choices (list, value, sort)
select list, value, (row_number() over (partition by list order by n desc, value))::int
from (
  select m.list, min(trim(r.fields->>m.k)) as value, count(*) as n, m.at_least
  from public.records r
  join (values ('service','item','service_item',2), ('appointment','group','appt_type',1), ('housing','group','housing_program',1),
               ('housing','outside_cm','outside_cm',1), ('income','source','income_source',1), ('income','benefits','benefits',1),
               ('treatment','need','treatment_need',1), ('exit','reason','exit_reason',3), ('exit','suspension','suspension_time',1),
               ('suspension','reason','suspension_reason',2)) as m(kind, k, list, at_least) on m.kind = r.kind
  where coalesce(trim(r.fields->>m.k), '') <> ''
  group by m.list, lower(trim(r.fields->>m.k)), m.at_least
) x where n >= at_least
on conflict do nothing;

insert into public.choices (list, value, sort)
select 'supply_location', v, (row_number() over (order by v))::int from (select distinct trim(location) v from public.supplies where coalesce(trim(location),'') <> '') s
on conflict do nothing;
insert into public.choices (list, value, sort)
select 'supply_unit', v, i from unnest(array['each','boxes','packs','cases','bags','pairs','rolls','bottles']) with ordinality as u(v, i)
on conflict do nothing;

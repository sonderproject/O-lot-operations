-- Rounds and laundry log (owner, 2026-12-18; phase 3).
-- Site rounds: the 3rd shift's "Hourly site rounds, with a photo of each round". One entry per round:
-- site, all clear or something to report, a short note (site condition only, no client health
-- details), and an optional photo kept in the private ops-files bucket under rounds/.
-- Laundry: the org's process from the reset doc (drop-off 3:00-3:15 pm, name on the bag, max 15
-- items; washed in the evening; handed out the next day; tell the lead about laundry in the trailer
-- more than 3 days). The client keeps the name and bed from when it was logged (like the trackers).

create table public.site_rounds (
  id uuid primary key default gen_random_uuid(),
  site_code text not null references public.sites(code),
  at timestamptz not null default now(),
  status text not null check (status in ('clear','issue')),
  note text not null default '' check (length(note) <= 500),
  photo_path text unique check (photo_path ~ '^rounds/[0-9a-f-]{36}\.(jpg|png|heic|heif|webp)$'),
  done_by uuid references public.profiles(id) on delete set null default auth.uid()
);
create index site_rounds_at on public.site_rounds (at desc);
alter table public.site_rounds enable row level security;
create policy site_rounds_read on public.site_rounds for select to authenticated using (app_private.is_member());
create policy site_rounds_insert on public.site_rounds for insert to authenticated
  with check (app_private.is_member() and done_by = (select auth.uid()));
create policy site_rounds_update on public.site_rounds for update to authenticated
  using (app_private.is_lead() or done_by = (select auth.uid())) with check (app_private.is_lead() or done_by = (select auth.uid()));
create policy site_rounds_delete on public.site_rounds for delete to authenticated
  using (app_private.is_lead() or done_by = (select auth.uid()));
create trigger site_rounds_audit after insert or update or delete on public.site_rounds for each row execute function app_private.audit();

create table public.laundry (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid references public.participants(id) on delete set null,
  client_name text not null check (length(trim(client_name)) between 1 and 120),
  uid text not null default '',
  tent_code text not null default '',
  items int check (items between 1 and 50),
  note text not null default '' check (length(note) <= 300),
  status text not null default 'dropped' check (status in ('dropped','washed','returned')),
  dropped_at timestamptz not null default now(),
  dropped_by uuid references public.profiles(id) on delete set null default auth.uid(),
  washed_at timestamptz, washed_by uuid references public.profiles(id) on delete set null,
  returned_at timestamptz, returned_by uuid references public.profiles(id) on delete set null
);
create index laundry_open on public.laundry (status, dropped_at);
create index laundry_participant on public.laundry (participant_id);
alter table public.laundry enable row level security;
create policy laundry_read on public.laundry for select to authenticated using (app_private.is_member());
create policy laundry_insert on public.laundry for insert to authenticated
  with check (app_private.is_member() and dropped_by = (select auth.uid()));
create policy laundry_update on public.laundry for update to authenticated
  using (app_private.is_member()) with check (app_private.is_member());
create policy laundry_delete on public.laundry for delete to authenticated using (app_private.is_lead());
create trigger laundry_audit after insert or update or delete on public.laundry for each row execute function app_private.audit();

-- Impact: site rounds logged and laundry bags handed out in the period.
create or replace function public.impact_counts(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; housing_re text := '(hous|psh|sro|rrh|phws|vash)';
begin
  if not app_private.is_member() then raise exception 'not allowed'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 3700 then raise exception 'bad range'; end if;
  with rec as (select * from public.records where day between p_from and p_to),
  aud as (select * from public.audit_log where tbl = 'tents' and action = 'update'
          and (at at time zone 'America/Los_Angeles')::date between p_from and p_to)
  select jsonb_build_object(
    'services', (select count(*) from rec where kind = 'service'),
    'services_done', (select count(*) from rec where kind = 'service' and status in ('Provided','Completed')),
    'service_categories', coalesce((select jsonb_agg(jsonb_build_object('label', c, 'n', n) order by n desc) from
        (select coalesce(nullif(fields->>'category',''),'Other') c, count(*) n from rec where kind = 'service' group by 1) x), '[]'::jsonb),
    'appointments', (select count(*) from rec where kind = 'appointment'),
    'appointments_done', (select count(*) from rec where kind = 'appointment' and status = 'Completed'),
    'housing', (select count(*) from rec where kind = 'housing'),
    'treatment', (select count(*) from rec where kind = 'treatment'),
    'income', (select count(*) from rec where kind = 'income'),
    'grievances_resolved', (select count(*) from rec where kind = 'grievance' and status = 'Resolved'),
    'exits_to_housing', (select count(*) from rec where kind = 'exit' and (coalesce(fields->>'reason','') ~* housing_re or coalesce(note,'') ~* ('exit(ed)? to ' || housing_re))),
    'people_helped', (select count(distinct coalesce(participant_id::text, nullif(lower(uid),''), lower(client_name))) from rec where kind in ('service','appointment','housing','treatment','income')),
    'intakes', (select count(*) from public.participants where created_by is not null and (created_at at time zone 'America/Los_Angeles')::date between p_from and p_to),
    'cleanouts_done', (select count(*) from aud where (old_row->>'needs_cleanout')::boolean and not coalesce((new_row->>'needs_cleanout')::boolean, false)),
    'tents_replaced', (select count(*) from aud where (old_row->>'needs_replacement')::boolean and not coalesce((new_row->>'needs_replacement')::boolean, false)),
    'beds_reopened', (select count(*) from aud where old_row->>'status' = 'offline' and new_row->>'status' = 'open'),
    'wellness_checks', (select count(*) from public.wellness_checks where day between p_from and p_to),
    'wellness_rounds', (select count(*) from (select distinct day, round from public.wellness_checks where day between p_from and p_to) x),
    'tasks_done', (select count(*) from public.task_done where day between p_from and p_to),
    'avg_people', (select round(avg(n)) from (select day, sum(people) n from public.bed_snapshots where day between p_from and p_to group by day) x),
    'snapshot_days', (select count(distinct day) from public.bed_snapshots where day between p_from and p_to)
  ) || jsonb_build_object(
    'site_rounds', (select count(*) from public.site_rounds where (at at time zone 'America/Los_Angeles')::date between p_from and p_to),
    'laundry_bags', (select count(*) from public.laundry where status = 'returned' and (returned_at at time zone 'America/Los_Angeles')::date between p_from and p_to)
  ) into r;
  return r;
end $$;
revoke all on function public.impact_counts(date, date) from public, anon;
grant execute on function public.impact_counts(date, date) to authenticated;

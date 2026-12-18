-- Impact page + daily bed report (owner, 2026-12-18). Counts only, never names or demographics.
-- 1) Bed snapshots: one row per site per shelter day, refreshed every hour (last one of the day
--    stands), so past days can be reported. Same rules as lib/ops/tent-state.ts.
create table public.bed_snapshots (
  day date not null, site_code text not null references public.sites(code),
  total int not null, occupied int not null, ready int not null, offline int not null,
  cleanout int not null, replacement int not null, people int not null,
  taken_at timestamptz not null default now(),
  primary key (day, site_code)
);
alter table public.bed_snapshots enable row level security;
create policy bed_snapshots_read on public.bed_snapshots for select to authenticated using (app_private.is_member());
revoke all on public.bed_snapshots from anon;

create or replace function app_private.take_bed_snapshot() returns void language sql security definer set search_path = '' as $$
  with ppl as (select tent_id, count(*) n from public.participants where active and tent_id is not null group by tent_id),
  t as (select x.site_code, x.status, coalesce(x.needs_cleanout,false) co, coalesce(x.needs_replacement,false) rp, coalesce(p.n,0) n
        from public.tents x left join ppl p on p.tent_id = x.id)
  insert into public.bed_snapshots (day, site_code, total, occupied, ready, offline, cleanout, replacement, people, taken_at)
  select (now() at time zone 'America/Los_Angeles')::date, site_code, count(*),
    count(*) filter (where n > 0),
    count(*) filter (where n = 0 and not co and not rp and status <> 'offline'),
    count(*) filter (where n = 0 and status = 'offline'),
    count(*) filter (where co), count(*) filter (where rp), sum(n), now()
  from t group by site_code
  on conflict (day, site_code) do update set total = excluded.total, occupied = excluded.occupied, ready = excluded.ready,
    offline = excluded.offline, cleanout = excluded.cleanout, replacement = excluded.replacement, people = excluded.people, taken_at = excluded.taken_at;
$$;
revoke all on function app_private.take_bed_snapshot() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('olot-bed-snapshot', '5 * * * *', $$select app_private.take_bed_snapshot()$$);
select app_private.take_bed_snapshot();

-- 2) Impact counts for a date range (shelter days). Signed-in staff only; returns numbers only.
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
  ) into r;
  return r;
end $$;
revoke all on function public.impact_counts(date, date) from public, anon;
grant execute on function public.impact_counts(date, date) to authenticated;

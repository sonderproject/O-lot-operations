-- Speed (2026-12-17): the missed-check counter is worked out in the database, so pages
-- get one small row per person instead of every check from the last three weeks.
-- Same rule as lib/ops/wellness.ts missedStreak: misses in a row since the person was last
-- there; Locked neither counts nor resets. Runs as the caller, so row-level security applies.
create or replace function public.wellness_streaks(since date)
returns table (participant_id uuid, streak int, last_missed_at timestamptz)
language sql stable security invoker set search_path = public as $$
  with c as (
    select w.participant_id, w.status, w.checked_at,
           w.day::text || case when w.round = 'pm' then '2' else '1' end as k
    from public.wellness_checks w where w.day >= since
  ), lp as (
    select c.participant_id, max(c.k) filter (where c.status = 'present') as last_here from c group by 1
  )
  select c.participant_id, count(*)::int,
         (array_agg(c.checked_at order by c.k desc))[1]
  from c join lp using (participant_id)
  where c.status = 'not_present' and c.k > coalesce(lp.last_here, '')
  group by 1
$$;
revoke all on function public.wellness_streaks(date) from public, anon;
grant execute on function public.wellness_streaks(date) to authenticated;

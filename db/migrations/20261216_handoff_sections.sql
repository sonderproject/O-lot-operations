-- Handoff sections for the Teams copy (owner, 2026-12-16): incidents/events, notices/changes, equipment check.
alter table public.handoffs
  add column incidents text not null default '' check (length(incidents) <= 2000),
  add column notices text not null default '' check (length(notices) <= 2000),
  add column equipment_ok boolean,
  add column equipment_note text not null default '' check (length(equipment_note) <= 500);
alter table public.handoffs drop constraint if exists handoffs_body_check;
alter table public.handoffs add constraint handoffs_body_check check (length(body) <= 4000);
alter table public.handoffs add constraint handoffs_not_empty check (
  length(trim(body)) > 0 or length(trim(incidents)) > 0 or length(trim(notices)) > 0 or length(trim(follow_ups)) > 0 or equipment_ok is not null);

-- Roster changes (move-ins, moves, exits) in a shift window, for the handoff. Lead/Admin only; max 12 hours.
create or replace function public.handoff_roster_changes(p_from timestamptz, p_to timestamptz)
returns table (at timestamptz, action text, full_name text, old_tent uuid, new_tent uuid, was_active boolean, is_active boolean)
language sql stable security definer set search_path = '' as $$
  select a.at, a.action,
         coalesce(a.new_row->>'full_name', a.old_row->>'full_name'),
         nullif(a.old_row->>'tent_id','')::uuid, nullif(a.new_row->>'tent_id','')::uuid,
         (a.old_row->>'active')::boolean, (a.new_row->>'active')::boolean
  from public.audit_log a
  where app_private.is_lead() and a.tbl = 'participants' and a.actor is not null
    and a.at >= p_from and a.at < p_to and p_to - p_from <= interval '12 hours'
  order by a.at;
$$;
revoke all on function public.handoff_roster_changes(timestamptz, timestamptz) from public, anon;
grant execute on function public.handoff_roster_changes(timestamptz, timestamptz) to authenticated;

-- Equipment checklist (owner, 2026-12-16): radios, keys, phones — each true (turned in) / false (missing).
alter table public.handoffs add column equipment jsonb not null default '{}'::jsonb
  check (jsonb_typeof(equipment) = 'object');

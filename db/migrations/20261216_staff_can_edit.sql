-- Owner's decision, 2026-12-16: staff do the everyday work. Everyone signed in can add and
-- change posts and shift notes; only admins change coverage. No sign-in code requirement.

create or replace function app_private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin' and active);
$$;

drop policy if exists coverage_events_lead on public.coverage_events;
create policy coverage_events_admin on public.coverage_events for all to authenticated
  using (app_private.is_admin()) with check (app_private.is_admin());

drop policy if exists post_assignments_lead on public.post_assignments;
create policy post_assignments_member on public.post_assignments for all to authenticated
  using (app_private.is_member()) with check (app_private.is_member());

drop policy if exists shift_notes_lead on public.shift_notes;
create policy shift_notes_member on public.shift_notes for all to authenticated
  using (app_private.is_member()) with check (app_private.is_member());

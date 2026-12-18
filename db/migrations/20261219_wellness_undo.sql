-- Undo on the wellness round (owner, 2026-12-18: bulk row checks for staff who aren't tech savvy):
-- a person can take back a check they made in the last 15 minutes. Older ones stay Lead/Admin only.
create policy checks_own_undo on public.wellness_checks for delete to authenticated
  using (app_private.is_member() and checked_by = (select auth.uid()) and checked_at > now() - interval '15 minutes');

-- Owner's decision, 2026-12-16: shift handoffs are for Lead and Admin accounts only.
drop policy if exists handoffs_read on public.handoffs;
create policy handoffs_read on public.handoffs for select to authenticated using (app_private.is_lead());
drop policy if exists handoffs_insert on public.handoffs;
create policy handoffs_insert on public.handoffs for insert to authenticated
  with check (author_id = (select auth.uid()) and app_private.is_lead());
drop policy if exists handoffs_update_own on public.handoffs;
create policy handoffs_update_own on public.handoffs for update to authenticated
  using (author_id = (select auth.uid()) and app_private.is_lead()) with check (author_id = (select auth.uid()));
drop policy if exists acks_read on public.handoff_acks;
create policy acks_read on public.handoff_acks for select to authenticated using (app_private.is_lead());
drop policy if exists acks_insert on public.handoff_acks;
create policy acks_insert on public.handoff_acks for insert to authenticated
  with check (profile_id = (select auth.uid()) and app_private.is_lead());

-- Towel & washcloth checkout log (owner, 2027-01-01): replaces the paper sheet at the shower post.
-- One row per checkout: who, when it went out, when it came back. The client's badge is held by
-- staff until the towel and washcloth are returned (a process rule, nothing stored about the badge).
-- Name, UID and bed are copied as they were at checkout (like laundry and the trackers).

create table public.towel_log (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid references public.participants(id) on delete set null,
  client_name text not null check (length(trim(client_name)) between 1 and 120),
  uid text not null default '',
  tent_code text not null default '',
  out_at timestamptz not null default now(),
  out_by uuid references public.profiles(id) on delete set null default auth.uid(),
  returned_at timestamptz,
  returned_by uuid references public.profiles(id) on delete set null
);
create index towel_log_open on public.towel_log (returned_at, out_at desc);
create index towel_log_participant on public.towel_log (participant_id);
alter table public.towel_log enable row level security;
create policy towel_log_read on public.towel_log for select to authenticated using (app_private.is_member());
create policy towel_log_insert on public.towel_log for insert to authenticated
  with check (app_private.is_member() and out_by = (select auth.uid()));
create policy towel_log_update on public.towel_log for update to authenticated
  using (app_private.is_member()) with check (app_private.is_member());
create policy towel_log_delete on public.towel_log for delete to authenticated using (app_private.is_lead());
create trigger towel_log_audit after insert or update or delete on public.towel_log for each row execute function app_private.audit();

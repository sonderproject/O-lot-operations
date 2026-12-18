-- Admin control panel round (owner, 2026-12-17).
-- 1. Remote sign-out + "since your last shift" (account_state)
-- 2. Tasks: auto-complete (Admin decides) and "Skip today" (Lead/Admin)
-- 3. Exits and suspensions are Admin only (Leads keep everything else)
-- 4. Documents & notices: categories, TOS Admin only (database + storage), fill-in fields,
--    served notices with deadlines, a copy on the client's file

-- 1. Account state -----------------------------------------------------------------------------
-- Not on profiles: people can update their own profile row, and these must only change through
-- the functions below. No audit trigger (last_seen changes every few minutes).
create table public.account_state (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  last_seen_at timestamptz,
  away_since timestamptz,          -- when they were last on before this sign-in ("since your last shift")
  signout_before timestamptz       -- Admin "sign out everywhere": tokens issued before this stop working
);
alter table public.account_state enable row level security;
create policy account_state_read on public.account_state for select to authenticated
  using (profile_id = (select auth.uid()) or app_private.is_admin());

-- A token issued before an Admin's remote sign-out no longer counts as signed in.
create or replace function app_private.token_ok() returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from public.account_state a
    where a.profile_id = (select auth.uid()) and a.signout_before is not null
      and coalesce(((select auth.jwt()) ->> 'iat')::bigint, 0) < extract(epoch from a.signout_before)::bigint);
$$;
create or replace function app_private.is_member() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and active) and app_private.token_ok();
$$;
create or replace function app_private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin' and active) and app_private.token_ok();
$$;

-- Called on sign-in (p_login) and every few minutes while signed in.
create or replace function public.note_seen(p_login boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or not app_private.is_member() then return; end if;
  insert into public.account_state (profile_id, last_seen_at) values (me, now())
  on conflict (profile_id) do update set
    away_since = case when p_login and public.account_state.last_seen_at < now() - interval '2 hours'
                      then public.account_state.last_seen_at else public.account_state.away_since end,
    last_seen_at = now();
end $$;
revoke all on function public.note_seen(boolean) from public, anon;
grant execute on function public.note_seen(boolean) to authenticated;

-- Admin: end every sign-in of one person (lost or shared phone). Logged.
create or replace function public.admin_sign_out(p_profile uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.is_admin() then raise exception 'Admins only'; end if;
  if p_profile = auth.uid() then raise exception 'Use Sign out everywhere for your own account'; end if;
  insert into public.account_state (profile_id, signout_before) values (p_profile, now())
  on conflict (profile_id) do update set signout_before = now();
  delete from auth.refresh_tokens where user_id = p_profile::text;
  delete from auth.sessions where user_id = p_profile;
  insert into public.access_log (action, what) values ('sign_out', 'profile ' || p_profile);
end $$;
revoke all on function public.admin_sign_out(uuid) from public, anon;
grant execute on function public.admin_sign_out(uuid) to authenticated;

-- Changes on the roster since a time (max 3 days back), for "Since your last shift" on Today.
create or replace function public.changes_since(p_since timestamptz)
returns table (at timestamptz, action text, full_name text, old_tent uuid, new_tent uuid, was_active boolean, is_active boolean,
               tent uuid, cleanout boolean, replacement boolean)
language sql stable security definer set search_path = '' as $$
  select a.at, a.action, coalesce(a.new_row->>'full_name', a.old_row->>'full_name'),
         nullif(a.old_row->>'tent_id','')::uuid, nullif(a.new_row->>'tent_id','')::uuid,
         (a.old_row->>'active')::boolean, (a.new_row->>'active')::boolean, null::uuid, null::boolean, null::boolean
  from public.audit_log a
  where app_private.is_member() and a.tbl = 'participants' and a.actor is not null
    and a.at >= greatest(p_since, now() - interval '3 days')
  union all
  select a.at, 'flag', null, null, null, null, null, (a.new_row->>'id')::uuid,
         (a.new_row->>'needs_cleanout')::boolean and not coalesce((a.old_row->>'needs_cleanout')::boolean, false),
         (a.new_row->>'needs_replacement')::boolean and not coalesce((a.old_row->>'needs_replacement')::boolean, false)
  from public.audit_log a
  where app_private.is_member() and a.tbl = 'tents' and a.action = 'UPDATE'
    and a.at >= greatest(p_since, now() - interval '3 days')
    and (((a.new_row->>'needs_cleanout')::boolean and not coalesce((a.old_row->>'needs_cleanout')::boolean, false))
      or ((a.new_row->>'needs_replacement')::boolean and not coalesce((a.old_row->>'needs_replacement')::boolean, false)))
  order by 1;
$$;
revoke all on function public.changes_since(timestamptz) from public, anon;
grant execute on function public.changes_since(timestamptz) to authenticated;

-- 2. Tasks --------------------------------------------------------------------------------------
alter table public.tasks add column auto_complete boolean not null default false;
update public.tasks set auto_complete = true where repeat = 'daily';

-- Only an Admin picks auto-complete. A Lead's new daily task is auto by default; edits keep it.
create or replace function app_private.task_auto_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') = 'authenticated' and not app_private.is_admin() then
    if tg_op = 'INSERT' then new.auto_complete := new.repeat = 'daily';
    else new.auto_complete := old.auto_complete; end if;
  end if;
  return new;
end $$;
create trigger tasks_auto_guard before insert or update on public.tasks for each row execute function app_private.task_auto_guard();

create table public.task_skips (
  task_id uuid not null references public.tasks(id) on delete cascade,
  day date not null,
  skipped_by uuid references public.profiles(id) on delete set null default auth.uid(),
  at timestamptz not null default now(),
  primary key (task_id, day)
);
alter table public.task_skips enable row level security;
create policy task_skips_read on public.task_skips for select to authenticated using (app_private.is_member());
create policy task_skips_lead on public.task_skips for all to authenticated using (app_private.is_lead()) with check (app_private.is_lead());
create trigger task_skips_audit after insert or update or delete on public.task_skips for each row execute function app_private.audit();

-- 3. Exits and suspensions: Admin only ------------------------------------------------------------
drop policy if exists records_insert on public.records;
drop policy if exists records_update on public.records;
create policy records_insert on public.records for insert to authenticated
  with check (app_private.is_member() and (kind not in ('exit','suspension') or app_private.is_admin()));
create policy records_update on public.records for update to authenticated
  using (app_private.is_member() and (kind not in ('exit','suspension') or app_private.is_admin()))
  with check (app_private.is_member() and (kind not in ('exit','suspension') or app_private.is_admin()));

create or replace function app_private.exit_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') = 'authenticated' and not app_private.is_admin()
     and ((old.active and not new.active) or (old.exited_on is null and new.exited_on is not null)) then
    raise exception 'Only an Admin can exit a client';
  end if;
  return new;
end $$;
create trigger participants_exit_guard before update on public.participants for each row execute function app_private.exit_guard();

-- 4. Documents & notices -----------------------------------------------------------------------
-- Templates: form | notice (any staff print) | tos (Admin only) | other.
-- Client files: signed (uploaded) | notice / tos (a served copy). TOS files live under tos/ in storage.
alter table public.files add column category text not null default 'form'
  check (category in ('form','notice','tos','other','signed'));
update public.files set category = 'signed' where kind = 'client';
alter table public.files add column fields jsonb not null default '[]'::jsonb check (jsonb_typeof(fields) = 'array');
alter table public.files add column deadline_days smallint check (deadline_days between 0 and 90);
alter table public.files drop constraint files_path_check;
alter table public.files add constraint files_path_check check (path ~ '^(template|client|tos)/[0-9a-f-]{36}\.[a-z0-9]{1,5}$');
alter table public.files add constraint files_tos_path check ((category = 'tos') = (path like 'tos/%'));

drop policy files_read on public.files;
drop policy files_insert on public.files;
drop policy files_delete on public.files;
drop policy files_update on public.files;
create policy files_read on public.files for select to authenticated
  using (app_private.is_member() and (category <> 'tos' or app_private.is_admin()));
create policy files_insert on public.files for insert to authenticated
  with check (app_private.is_member() and uploaded_by = (select auth.uid()) and (category <> 'tos' or app_private.is_admin()));
create policy files_delete on public.files for delete to authenticated
  using ((app_private.is_lead() or uploaded_by = (select auth.uid())) and (category <> 'tos' or app_private.is_admin()));
create policy files_update on public.files for update to authenticated
  using (app_private.is_lead() and kind = 'template' and (category <> 'tos' or app_private.is_admin()))
  with check (app_private.is_lead() and kind = 'template' and (category <> 'tos' or app_private.is_admin()));

drop policy ops_files_read on storage.objects;
drop policy ops_files_insert on storage.objects;
drop policy ops_files_delete on storage.objects;
create policy ops_files_read on storage.objects for select to authenticated
  using (bucket_id = 'ops-files' and app_private.is_member() and (name not like 'tos/%' or app_private.is_admin()));
create policy ops_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'ops-files' and app_private.is_member() and (name not like 'tos/%' or app_private.is_admin()));
create policy ops_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'ops-files' and (app_private.is_lead() or owner_id = (select auth.uid())::text)
         and (name not like 'tos/%' or app_private.is_admin()));

-- A notice served to a client: what, when, due date, the filled copy, and when it was settled.
create table public.notice_serves (
  id uuid primary key default gen_random_uuid(),
  template_id uuid references public.files(id) on delete set null,
  file_id uuid references public.files(id) on delete set null,
  participant_id uuid references public.participants(id) on delete set null,
  category text not null check (category in ('notice','tos')),
  title text not null check (length(trim(title)) between 1 and 160),
  served_on date not null,
  due_on date,
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  served_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index notice_serves_open on public.notice_serves (due_on) where resolved_at is null;
alter table public.notice_serves enable row level security;
create policy notice_serves_read on public.notice_serves for select to authenticated
  using (app_private.is_member() and (category <> 'tos' or app_private.is_admin()));
create policy notice_serves_insert on public.notice_serves for insert to authenticated
  with check (app_private.is_member() and served_by = (select auth.uid()) and (category <> 'tos' or app_private.is_admin()));
create policy notice_serves_update on public.notice_serves for update to authenticated
  using (app_private.is_member() and (category <> 'tos' or app_private.is_admin()))
  with check (app_private.is_member() and (category <> 'tos' or app_private.is_admin()));
create policy notice_serves_delete on public.notice_serves for delete to authenticated using (app_private.is_admin());
create trigger notice_serves_audit after insert or update or delete on public.notice_serves for each row execute function app_private.audit();

-- 5. Personal invite links (owner, 2026-12-17) -----------------------------------------------------
-- The Admin sends the link from their own email app. The link's token proves the invite, so an account
-- for an invited email can only be made by whoever holds the link (Supabase's built-in email only
-- reaches the project team, so the app doesn't rely on a confirmation email). Invites sent through the
-- Auth admin API (invited_at set) still work without a token.
alter table public.invites add column token text not null default replace(gen_random_uuid()::text, '-', '');
create or replace function app_private.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
declare inv public.invites%rowtype;
begin
  select * into inv from public.invites where lower(email) = lower(new.email);
  if found and (new.invited_at is not null or coalesce(new.raw_user_meta_data->>'invite_token', '') = inv.token) then
    insert into public.profiles (id, email, full_name, role)
    values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name',''), inv.role);
    if inv.staff_id is not null then
      update public.staff set profile_id = new.id where id = inv.staff_id and profile_id is null;
    end if;
    delete from public.invites where email = inv.email;
  end if;
  return new;
end $$;

-- 6. Access log: also served notices and remote sign-outs.
alter table public.access_log drop constraint access_log_action_check;
alter table public.access_log add constraint access_log_action_check check (action in ('export','clarity_note','download','notice','sign_out'));

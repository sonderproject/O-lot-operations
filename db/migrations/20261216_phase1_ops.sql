-- Phase 1: roles, staff, schedule, coverage, daily posts, shift notes, handoffs, activity log.

-- Roles: admin (program manager), lead (shift leads, coordinators), staff.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin','lead','staff'));
alter table public.invites drop constraint if exists invites_role_check;
alter table public.invites add constraint invites_role_check check (role in ('admin','lead','staff'));

-- Admins only count as admins after their sign-in code (aal2).
create or replace function app_private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin' and active)
     and coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2';
$$;
create or replace function app_private.is_lead() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'lead' and active)
      or app_private.is_admin();
$$;

-- No more "first sign-up becomes admin": accounts come only from invites.
create or replace function app_private.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
declare inv public.invites%rowtype;
begin
  select * into inv from public.invites where lower(email) = lower(new.email);
  if found then
    insert into public.profiles (id, email, full_name, role)
    values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name',''), inv.role);
    if inv.staff_id is not null then
      update public.staff set profile_id = new.id where id = inv.staff_id and profile_id is null;
    end if;
    delete from public.invites where email = inv.email;
  end if;
  return new;
end $$;

create table public.sites (
  code text primary key,
  name text not null,
  active boolean not null default true,
  sort int not null default 0
);

create table public.shift_types (
  code smallint primary key check (code between 1 and 3),
  label text not null,
  starts time not null,
  ends time not null,
  min_staff int not null default 2 check (min_staff >= 0)
);

create table public.staff (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(trim(full_name)) > 0),
  position text not null default 'shelter_staff' check (position in ('shelter_staff','case_manager','coordinator','shift_lead','other')),
  home_shift smallint references public.shift_types(code),
  active boolean not null default true,
  profile_id uuid unique references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index staff_name_unique on public.staff (lower(full_name));

alter table public.invites add column staff_id uuid references public.staff(id) on delete set null;

-- Weekly base schedule: one shift per person per weekday (1 = Monday ... 7 = Sunday).
create table public.staff_patterns (
  staff_id uuid not null references public.staff(id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  shift smallint not null references public.shift_types(code),
  primary key (staff_id, weekday)
);

-- Changes to the base schedule on a given day.
create table public.coverage_events (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  shift smallint not null references public.shift_types(code),
  staff_id uuid not null references public.staff(id) on delete cascade,
  kind text not null check (kind in ('call_out','pto','ncns','sick','bereavement','sent_home','cover','other')),
  starts time,
  ends time,
  note text not null default '' check (length(note) <= 500),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index coverage_events_day on public.coverage_events (day, shift);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  site_code text references public.sites(code),
  shifts smallint[] not null default '{1,2,3}',
  sort int not null default 0,
  active boolean not null default true
);

create table public.post_assignments (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  shift smallint not null references public.shift_types(code),
  post_id uuid not null references public.posts(id) on delete cascade,
  staff_id uuid references public.staff(id) on delete cascade,
  note text not null default '' check (length(note) <= 200),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (staff_id is not null or note <> '')
);
create unique index post_assignments_one_person on public.post_assignments (day, shift, post_id, staff_id) where staff_id is not null;
create index post_assignments_day on public.post_assignments (day, shift);

-- The "Coverage Notes" column: one note per day and shift.
create table public.shift_notes (
  day date not null,
  shift smallint not null references public.shift_types(code),
  note text not null default '' check (length(note) <= 1000),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (day, shift)
);

create table public.handoffs (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  shift smallint not null references public.shift_types(code),
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (length(trim(body)) > 0 and length(body) <= 4000),
  follow_ups text not null default '' check (length(follow_ups) <= 2000),
  created_at timestamptz not null default now()
);
create index handoffs_day on public.handoffs (day desc, shift desc);

create table public.handoff_acks (
  handoff_id uuid not null references public.handoffs(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  acked_at timestamptz not null default now(),
  primary key (handoff_id, profile_id)
);

-- Activity log, written only by triggers.
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  tbl text not null,
  action text not null,
  old_row jsonb,
  new_row jsonb
);
create index audit_log_at on public.audit_log (at desc);

create or replace function app_private.audit() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (actor, tbl, action, old_row, new_row)
  values ((select auth.uid()), tg_table_name, lower(tg_op),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

do $$ declare t text; begin
  foreach t in array array['profiles','invites','sites','shift_types','staff','staff_patterns','coverage_events','posts','post_assignments','shift_notes','handoffs'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function app_private.audit()', t || '_audit', t);
  end loop;
end $$;

-- Row-level security.
alter table public.sites enable row level security;
alter table public.shift_types enable row level security;
alter table public.staff enable row level security;
alter table public.staff_patterns enable row level security;
alter table public.coverage_events enable row level security;
alter table public.posts enable row level security;
alter table public.post_assignments enable row level security;
alter table public.shift_notes enable row level security;
alter table public.handoffs enable row level security;
alter table public.handoff_acks enable row level security;
alter table public.audit_log enable row level security;

do $$ declare t text; begin
  -- Everyone signed in reads; admins change.
  foreach t in array array['sites','shift_types','staff','staff_patterns','posts'] loop
    execute format('create policy %I on public.%I for select to authenticated using (app_private.is_member())', t || '_read', t);
    execute format('create policy %I on public.%I for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin())', t || '_admin', t);
  end loop;
  -- Everyone signed in reads; leads and admins change.
  foreach t in array array['coverage_events','post_assignments','shift_notes'] loop
    execute format('create policy %I on public.%I for select to authenticated using (app_private.is_member())', t || '_read', t);
    execute format('create policy %I on public.%I for all to authenticated using (app_private.is_lead()) with check (app_private.is_lead())', t || '_lead', t);
  end loop;
end $$;

create policy handoffs_read on public.handoffs for select to authenticated using (app_private.is_member());
create policy handoffs_insert on public.handoffs for insert to authenticated
  with check (author_id = (select auth.uid()) and app_private.is_member());
create policy handoffs_update_own on public.handoffs for update to authenticated
  using (author_id = (select auth.uid()) and app_private.is_member()) with check (author_id = (select auth.uid()));
create policy handoffs_admin_delete on public.handoffs for delete to authenticated using (app_private.is_admin());

create policy acks_read on public.handoff_acks for select to authenticated using (app_private.is_member());
create policy acks_insert on public.handoff_acks for insert to authenticated
  with check (profile_id = (select auth.uid()) and app_private.is_member());

create policy audit_admin_read on public.audit_log for select to authenticated using (app_private.is_admin());

-- Starting setup from the Safe Sleep sheets.
insert into public.sites (code, name, sort) values ('S2', 'Site 2', 1), ('SV', 'Site V', 2);
insert into public.shift_types (code, label, starts, ends, min_staff) values
  (1, '1st shift', '06:30', '15:00', 3),
  (2, '2nd shift', '14:30', '23:00', 3),
  (3, '3rd shift', '22:30', '07:00', 2);
insert into public.posts (name, site_code, sort) values
  ('Showers/Laundry', null, 1),
  ('Site 2 Safety Post', 'S2', 2),
  ('Site 2 Office', 'S2', 3),
  ('Site V Safety Post', 'SV', 4),
  ('Site V Office', 'SV', 5),
  ('Daily Wellness Checks Site 2', 'S2', 6),
  ('Daily Wellness Checks Site V', 'SV', 7);

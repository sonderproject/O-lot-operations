-- Tasks board (owner's decisions, 2026-12-16):
-- one shared board everyone sees; Lead/Admin add, assign, change and remove tasks;
-- staff comment on any task and check off tasks assigned to them (person or shift);
-- assign to a person, a shift or everyone; one-off, daily or weekly repeats.

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 120),
  details text not null default '' check (length(details) <= 500),
  site_code text references public.sites(code),
  assign_kind text not null check (assign_kind in ('person','shift','everyone')),
  staff_id uuid references public.staff(id) on delete set null,
  shift smallint references public.shift_types(code),
  repeat text not null default 'none' check (repeat in ('none','daily','weekly')),
  weekdays smallint[] not null default '{}',
  starts_on date not null,
  ends_on date,
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (assign_kind <> 'person' or staff_id is not null),
  check (assign_kind <> 'shift' or shift is not null),
  check (repeat <> 'weekly' or cardinality(weekdays) > 0),
  check (ends_on is null or ends_on >= starts_on)
);
create index tasks_active_idx on public.tasks (active, starts_on);

-- One row per task per day it was done (works for one-off and repeating tasks).
create table public.task_done (
  task_id uuid not null references public.tasks(id) on delete cascade,
  day date not null,
  done_by uuid not null references public.profiles(id) on delete cascade,
  done_at timestamptz not null default now(),
  primary key (task_id, day)
);

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  day date not null,
  author uuid not null references public.profiles(id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index task_comments_task_day on public.task_comments (task_id, day);

alter table public.tasks enable row level security;
alter table public.task_done enable row level security;
alter table public.task_comments enable row level security;

create policy tasks_read on public.tasks for select to authenticated using (app_private.is_member());
create policy tasks_lead on public.tasks for all to authenticated using (app_private.is_lead()) with check (app_private.is_lead());

-- Check off: Lead/Admin any task; staff a task assigned to them, or to a shift
-- (the app also checks they're working that shift).
create policy task_done_read on public.task_done for select to authenticated using (app_private.is_member());
create policy task_done_insert on public.task_done for insert to authenticated with check (
  app_private.is_member() and done_by = (select auth.uid()) and (
    app_private.is_lead() or exists (
      select 1 from public.tasks t where t.id = task_id and t.active and (
        t.assign_kind = 'shift'
        or (t.assign_kind = 'person' and t.staff_id = (select s.id from public.staff s where s.profile_id = (select auth.uid())))
      ))));
create policy task_done_delete on public.task_done for delete to authenticated using (
  app_private.is_lead() or (app_private.is_member() and done_by = (select auth.uid())));

create policy task_comments_read on public.task_comments for select to authenticated using (app_private.is_member());
create policy task_comments_insert on public.task_comments for insert to authenticated
  with check (app_private.is_member() and author = (select auth.uid()));
create policy task_comments_delete on public.task_comments for delete to authenticated using (
  app_private.is_lead() or (app_private.is_member() and author = (select auth.uid())));

grant select, insert, update, delete on public.tasks, public.task_done, public.task_comments to authenticated;

do $$ declare t text; begin
  foreach t in array array['tasks','task_done','task_comments'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function app_private.audit()', t || '_audit', t);
  end loop;
end $$;

-- Optional time of day; the board sorts by shift, then time (owner, 2026-12-16).
alter table public.tasks add column at time;

-- Several people on one task instead of a copy per person (owner, 2026-12-16).
alter table public.tasks add column staff_ids uuid[] not null default '{}';
update public.tasks set staff_ids = array[staff_id] where staff_id is not null;
alter table public.tasks drop constraint if exists tasks_check;
alter table public.tasks add constraint tasks_person_check check (assign_kind <> 'person' or cardinality(staff_ids) between 1 and 10);
drop policy task_done_insert on public.task_done;
create policy task_done_insert on public.task_done for insert to authenticated with check (
  app_private.is_member() and done_by = (select auth.uid()) and (
    app_private.is_lead() or exists (
      select 1 from public.tasks t where t.id = task_id and t.active and (
        t.assign_kind = 'shift'
        or (t.assign_kind = 'person' and (select s.id from public.staff s where s.profile_id = (select auth.uid())) = any(t.staff_ids))
      ))));
-- staff_id kept briefly so the old live app kept working; dropped once this went live:
alter table public.tasks drop column staff_id;

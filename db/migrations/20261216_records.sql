-- Roster trackers, exports and uploads (owner approved 2026-12-16).
-- Owner's exception to the client-data rule: the roster workbook's trackers come into the app
-- (services, CM appointments, housing, grievances, treatment, income, exits). Wi-Fi stays out.

-- One table for every tracker. Shared columns are typed; each kind's own fields live in `fields`
-- (defined in lib/ops/records.ts). client_name / uid / tent are kept on the row so history from
-- the sheets (often people who have exited) stays readable.
create table public.records (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('service','appointment','housing','grievance','treatment','income','exit','suspension')),
  participant_id uuid references public.participants(id) on delete set null,
  client_name text not null default '' check (length(client_name) <= 160),
  uid text not null default '' check (length(uid) <= 60),
  tent text not null default '' check (length(tent) <= 20),
  day date,
  status text not null default '' check (length(status) <= 60),
  fields jsonb not null default '{}' check (jsonb_typeof(fields) = 'object' and length(fields::text) <= 4000),
  note text not null default '' check (length(note) <= 2000),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index records_kind_day on public.records (kind, day desc nulls last);
create index records_participant on public.records (participant_id);
create index records_uid on public.records (upper(uid)) where uid <> '';

alter table public.records enable row level security;
create policy records_read on public.records for select to authenticated using (app_private.is_member());
-- Everyone signed in adds and changes tracker entries; exits and suspensions are Lead/Admin only; removing is Lead/Admin.
create policy records_insert on public.records for insert to authenticated
  with check (app_private.is_member() and (kind not in ('exit','suspension') or app_private.is_lead()));
create policy records_update on public.records for update to authenticated
  using (app_private.is_member() and (kind not in ('exit','suspension') or app_private.is_lead()))
  with check (app_private.is_member() and (kind not in ('exit','suspension') or app_private.is_lead()));
create policy records_delete on public.records for delete to authenticated using (app_private.is_lead());
create trigger records_audit after insert or update or delete on public.records for each row execute function app_private.audit();

-- Staff may now edit people and move them (owner, 2026-12-16). Exiting stays Lead/Admin:
-- a staff update can't touch an exited person or leave someone inactive.
drop policy participants_lead_update on public.participants;
create policy participants_update on public.participants for update to authenticated
  using (app_private.is_lead() or (app_private.is_member() and active))
  with check (app_private.is_lead() or (app_private.is_member() and active and exited_on is null));

-- Animals per tent (from the roster's Formulas sheet). Tents stay Lead/Admin; everyone may set the count.
alter table public.tents add column animals smallint not null default 0 check (animals between 0 and 20);
create function public.set_tent_animals(p_tent uuid, p_n int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.is_member() then raise exception 'not allowed'; end if;
  update public.tents set animals = greatest(0, least(20, p_n)) where id = p_tent;
end $$;
revoke execute on function public.set_tent_animals(uuid, int) from public, anon;
grant execute on function public.set_tent_animals(uuid, int) to authenticated;

-- Exports, Clarity note copies and file downloads: who, what, when. Read by Admin.
create table public.access_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid not null default auth.uid() references public.profiles(id) on delete set null,
  action text not null check (action in ('export','clarity_note','download')),
  what text not null default '' check (length(what) <= 200),
  rows int
);
create index access_log_at on public.access_log (at desc);
alter table public.access_log enable row level security;
create policy access_log_insert on public.access_log for insert to authenticated
  with check (app_private.is_member() and actor = (select auth.uid()));
create policy access_log_read on public.access_log for select to authenticated using (app_private.is_admin());

-- Uploads: blank form templates (Forms) and signed/filled forms attached to a client.
-- Files live in the private "ops-files" bucket under random ids; names stay in this table.
create table public.files (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('template','client')),
  participant_id uuid references public.participants(id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 160),
  path text not null unique check (path ~ '^(template|client)/[0-9a-f-]{36}\.[a-z0-9]{1,5}$'),
  mime text not null default '',
  size int not null check (size between 1 and 10485760),
  uploaded_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (kind = 'template' or participant_id is not null)
);
alter table public.files enable row level security;
create policy files_read on public.files for select to authenticated using (app_private.is_member());
create policy files_insert on public.files for insert to authenticated
  with check (app_private.is_member() and uploaded_by = (select auth.uid()));
create policy files_delete on public.files for delete to authenticated
  using (app_private.is_lead() or uploaded_by = (select auth.uid()));
create trigger files_audit after insert or update or delete on public.files for each row execute function app_private.audit();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ops-files', 'ops-files', false, 10485760,
  array['application/pdf','image/jpeg','image/png','image/heic','image/heif','image/webp',
        'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;
create policy ops_files_read on storage.objects for select to authenticated
  using (bucket_id = 'ops-files' and app_private.is_member());
create policy ops_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'ops-files' and app_private.is_member());
create policy ops_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'ops-files' and (app_private.is_lead() or owner_id = (select auth.uid())::text));

-- Lead/Admin rename or replace blank forms (owner, 2026-12-16).
create policy files_update on public.files for update to authenticated
  using (app_private.is_lead() and kind = 'template') with check (app_private.is_lead() and kind = 'template');

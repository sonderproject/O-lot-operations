-- Phase 2 (owner approved 2026-12-16): tents, participants (full name, Clarity UID, tent only),
-- wellness checks with a missed bed check counter (computed in the app from the checks).
create table public.tents (
  id uuid primary key default gen_random_uuid(),
  site_code text not null references public.sites(code),
  code text not null check (length(code) between 1 and 20),
  status text not null default 'open' check (status in ('open','offline')),
  note text not null default '' check (length(note) <= 200),
  created_at timestamptz not null default now(),
  unique (site_code, code)
);

create table public.participants (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  uid text not null default '' check (length(uid) <= 40),
  tent_id uuid references public.tents(id) on delete set null,
  active boolean not null default true,
  exited_on date,
  exit_reason text not null default '' check (length(exit_reason) <= 200),
  reviewed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index participants_uid_active on public.participants (upper(uid)) where active and uid <> '';
create index participants_tent on public.participants (tent_id) where active;

create table public.wellness_checks (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  tent_id uuid references public.tents(id) on delete set null,
  day date not null,
  round text not null check (round in ('am','pm')),
  status text not null check (status in ('present','not_present','locked')),
  note text not null default '' check (length(note) <= 300),
  checked_by uuid references public.profiles(id) on delete set null,
  checked_at timestamptz not null default now(),
  unique (participant_id, day, round)
);
create index wellness_checks_day on public.wellness_checks (day, round);

alter table public.tents enable row level security;
alter table public.participants enable row level security;
alter table public.wellness_checks enable row level security;

create policy tents_read on public.tents for select to authenticated using (app_private.is_member());
create policy tents_lead on public.tents for all to authenticated using (app_private.is_lead()) with check (app_private.is_lead());

create policy participants_read on public.participants for select to authenticated using (app_private.is_member());
create policy participants_intake on public.participants for insert to authenticated with check (app_private.is_member());
create policy participants_lead_update on public.participants for update to authenticated using (app_private.is_lead()) with check (app_private.is_lead());
create policy participants_lead_delete on public.participants for delete to authenticated using (app_private.is_lead());

create policy checks_read on public.wellness_checks for select to authenticated using (app_private.is_member());
create policy checks_insert on public.wellness_checks for insert to authenticated
  with check (app_private.is_member() and checked_by = (select auth.uid()));
create policy checks_update on public.wellness_checks for update to authenticated
  using (app_private.is_member()) with check (app_private.is_member() and checked_by = (select auth.uid()));
create policy checks_lead_delete on public.wellness_checks for delete to authenticated using (app_private.is_lead());

do $$ declare t text; begin
  foreach t in array array['tents','participants','wellness_checks'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function app_private.audit()', t || '_audit', t);
  end loop;
end $$;

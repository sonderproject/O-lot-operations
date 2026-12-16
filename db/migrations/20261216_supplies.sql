-- Supplies tracker (owner's decision, 2026-12-16): everyone signed in adds and changes supplies.
-- Participant supplies stay separate from operational supplies (org's Shelter Coordinator reset).
create table public.supplies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  kind text not null default 'participant' check (kind in ('participant','operational')),
  site_code text references public.sites(code),
  location text not null default '' check (length(location) <= 80),
  unit text not null default '' check (length(unit) <= 30),
  on_hand int not null default 0 check (on_hand >= 0),
  low_at int not null default 0 check (low_at >= 0),
  note text not null default '' check (length(note) <= 300),
  active boolean not null default true,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create unique index supplies_name_site on public.supplies (lower(name), coalesce(site_code, ''), kind);
alter table public.supplies enable row level security;
create policy supplies_read on public.supplies for select to authenticated using (app_private.is_member());
create policy supplies_member on public.supplies for all to authenticated
  using (app_private.is_member()) with check (app_private.is_member());
create trigger supplies_audit after insert or update or delete on public.supplies
  for each row execute function app_private.audit();

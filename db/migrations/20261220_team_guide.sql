-- Team Guide (owner, 2026-12-18): internal staff page for expectations, rules and operational needs.
-- Staff-only (signed in) to read, Admin only to edit. Starts with empty sections; the owner loads
-- the org's documents later. Every change goes to the activity log.
create table public.guide_sections (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 120),
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create table public.guide_items (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.guide_sections(id) on delete cascade,
  title text not null check (length(title) between 1 and 160),
  body text not null default '' check (length(body) <= 20000),
  sort int not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
create index guide_items_section on public.guide_items(section_id, sort);
alter table public.guide_sections enable row level security;
alter table public.guide_items enable row level security;
create policy guide_sections_read on public.guide_sections for select to authenticated using (app_private.is_member());
create policy guide_sections_admin on public.guide_sections for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());
create policy guide_items_read on public.guide_items for select to authenticated using (app_private.is_member());
create policy guide_items_admin on public.guide_items for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());
revoke all on public.guide_sections, public.guide_items from anon;
create trigger guide_sections_audit after insert or update or delete on public.guide_sections for each row execute function app_private.audit();
create trigger guide_items_audit after insert or update or delete on public.guide_items for each row execute function app_private.audit();
-- Data check (2026-12-18): resource directory edits were not in the activity log.
create trigger directory_sections_audit after insert or update or delete on public.directory_sections for each row execute function app_private.audit();
create trigger directory_items_audit after insert or update or delete on public.directory_items for each row execute function app_private.audit();
insert into public.guide_sections (title, sort) values
 ('Staff expectations', 1), ('Case manager expectations', 2), ('Operational expectations', 3),
 ('About the shelter: keep in mind', 4), ('Operational needs', 5), ('Rules', 6);

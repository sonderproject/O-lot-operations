-- Service Item Tracker (owner, 2027-01-01): replaces the paper sheet of who got sleeping bags,
-- jackets, etc. One list per item; staff tap a person on the roster when they give it. Each handout
-- also makes a Services entry (Basic Needs), so it counts on Impact and reaches the Excel queue.

create table public.item_lists (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  closed_at timestamptz
);

create table public.item_given (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.item_lists(id) on delete restrict,
  participant_id uuid references public.participants(id) on delete set null,
  client_name text not null default '',
  uid text not null default '',
  tent_code text not null default '',
  qty int not null default 1 check (qty between 1 and 50),
  given_at timestamptz not null default now(),
  given_by uuid references public.profiles(id) on delete set null default auth.uid(),
  record_id uuid references public.records(id) on delete set null,
  unique (list_id, participant_id)
);
create index item_given_participant on public.item_given (participant_id);

-- Name, UID and bed are copied from the roster here (not from the phone), then the Services entry is made.
create function app_private.item_given_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l public.item_lists; p public.participants; bed text; staff_name text; label text;
begin
  select * into l from public.item_lists where id = new.list_id;
  if l.closed_at is not null then raise exception 'list is closed'; end if;
  label := left(l.name, 180) || case when new.qty > 1 then ' x' || new.qty else '' end;
  if tg_op = 'UPDATE' then
    update public.records set fields = jsonb_set(fields, '{item}', to_jsonb(label)), updated_by = auth.uid(), updated_at = now()
      where id = new.record_id;
    return new;
  end if;
  select * into p from public.participants where id = new.participant_id and active;
  if p.id is null then raise exception 'not on the roster'; end if;
  select coalesce(code, '') into bed from public.tents where id = p.tent_id;
  select coalesce(full_name, '') into staff_name from public.profiles where id = auth.uid();
  new.client_name := p.full_name; new.uid := coalesce(p.uid, ''); new.tent_code := coalesce(bed, '');
  new.given_at := now(); new.given_by := auth.uid();
  insert into public.records (kind, participant_id, client_name, uid, tent, day, status, fields, created_by, updated_by)
  values ('service', p.id, new.client_name, new.uid, new.tent_code, (now() at time zone 'America/Los_Angeles')::date, 'Provided',
    jsonb_build_object('category', 'Basic Needs / Hygiene / Food', 'item', label, 'contact', 'In-Person', 'assigned', coalesce(staff_name, '')),
    auth.uid(), auth.uid())
  returning id into new.record_id;
  return new;
end $$;
create trigger item_given_write before insert or update of qty on public.item_given
  for each row execute function app_private.item_given_write();

-- Undo also takes back the Services entry.
create function app_private.item_given_undo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.records where id = old.record_id;
  return old;
end $$;
create trigger item_given_undo after delete on public.item_given
  for each row execute function app_private.item_given_undo();

alter table public.item_lists enable row level security;
create policy item_lists_read on public.item_lists for select to authenticated using (app_private.is_member());
create policy item_lists_insert on public.item_lists for insert to authenticated
  with check (app_private.is_member() and created_by = (select auth.uid()));
create policy item_lists_update on public.item_lists for update to authenticated
  using (app_private.is_lead()) with check (app_private.is_lead());
-- Only an empty list can go (the foreign key stops the rest): a mistake, not history.
create policy item_lists_delete on public.item_lists for delete to authenticated
  using (app_private.is_lead() or (app_private.is_member() and created_by = (select auth.uid())));

alter table public.item_given enable row level security;
create policy item_given_read on public.item_given for select to authenticated using (app_private.is_member());
create policy item_given_insert on public.item_given for insert to authenticated with check (app_private.is_member());
create policy item_given_update on public.item_given for update to authenticated
  using (app_private.is_member()) with check (app_private.is_member());
-- Whoever tapped it can undo it for a day; Lead/Admin any time.
create policy item_given_delete on public.item_given for delete to authenticated
  using (app_private.is_lead() or (app_private.is_member() and given_by = (select auth.uid()) and given_at > now() - interval '24 hours'));
revoke update on public.item_given from anon, authenticated;
grant update (qty) on public.item_given to authenticated;

create trigger item_lists_audit after insert or update or delete on public.item_lists for each row execute function app_private.audit();
create trigger item_given_audit after insert or update or delete on public.item_given for each row execute function app_private.audit();

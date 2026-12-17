-- Excel two-way sync, back end (owner, 2026-12-17: "build the back end now, connect it later").
-- The live Microsoft connection comes later; until then nothing reads the queue or calls the
-- apply function, and the app works exactly as before.
--
--   App -> Excel: every change to records, participants, tents and supplies lands in
--   sync_outbox (a trigger). The future connector reads it, writes the matching sheet rows
--   (layout in lib/ops/excel-map.ts) and marks them sent.
--   Excel -> App: the connector sends changed tracker rows to public.excel_apply(), which only
--   the server's service key can call. A row changed on both sides since the last sync is not
--   overwritten: it goes to sync_conflicts for an Admin to settle.
--   Changes that came from Excel are not queued back to Excel (no echo loop).

create table if not exists public.sync_outbox (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  tbl text not null,
  row_id uuid not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  sent_at timestamptz
);
create index if not exists sync_outbox_pending on public.sync_outbox (id) where sent_at is null;
create index if not exists sync_outbox_row on public.sync_outbox (tbl, row_id, at);

create table if not exists public.sync_rows (
  tbl text not null,
  row_id uuid not null,
  synced_at timestamptz not null default now(),
  primary key (tbl, row_id)
);

create table if not exists public.sync_conflicts (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  tbl text not null,
  row_id uuid,
  sheet text not null,
  app_row jsonb,
  excel_row jsonb not null,
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id)
);

alter table public.sync_outbox enable row level security;
alter table public.sync_rows enable row level security;
alter table public.sync_conflicts enable row level security;
-- Admin can see the queue and conflicts and mark a conflict settled; nobody writes them directly.
create policy sync_outbox_admin_read on public.sync_outbox for select to authenticated using (app_private.is_admin());
create policy sync_conflicts_admin_read on public.sync_conflicts for select to authenticated using (app_private.is_admin());
create policy sync_conflicts_admin_resolve on public.sync_conflicts for update to authenticated using (app_private.is_admin()) with check (app_private.is_admin());
-- sync_rows: no policies, so only the definer functions below touch it.

create or replace function app_private.sync_enqueue()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('app.sync_source', true), '') = 'excel' then return null; end if;
  insert into public.sync_outbox (tbl, row_id, action)
  values (tg_table_name, coalesce(new.id, old.id), lower(tg_op));
  return null;
end $$;

do $$ declare t text; begin
  foreach t in array array['records', 'participants', 'tents', 'supplies'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_sync', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function app_private.sync_enqueue()', t || '_sync', t);
  end loop;
end $$;

-- Excel -> App for the tracker sheets (one sheet per records kind). Each row:
-- { "app_id": uuid or null, "modified_at": timestamptz, "tent", "client_name", "uid", "day",
--   "status", "fields": {...}, "note" }. Returns counts.
create or replace function public.excel_apply(p_kind text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r jsonb; rec public.records; synced timestamptz; app_changed boolean; excel_changed boolean;
  pid uuid; new_id uuid; n_upd int := 0; n_new int := 0; n_skip int := 0; n_conf int := 0;
begin
  if p_kind not in ('service','appointment','housing','grievance','treatment','income','exit','suspension') then
    raise exception 'unknown sheet kind %', p_kind;
  end if;
  perform set_config('app.sync_source', 'excel', true);
  for r in select * from jsonb_array_elements(p_rows) loop
    rec := null;
    if coalesce(r->>'app_id', '') ~ '^[0-9a-f-]{36}$' then
      select * into rec from public.records where id = (r->>'app_id')::uuid and kind = p_kind;
    end if;
    if rec.id is not null then
      select s.synced_at into synced from public.sync_rows s where s.tbl = 'records' and s.row_id = rec.id;
      synced := coalesce(synced, '-infinity'::timestamptz);
      app_changed := exists (select 1 from public.sync_outbox o where o.tbl = 'records' and o.row_id = rec.id and o.at > synced);
      excel_changed := coalesce((r->>'modified_at')::timestamptz, now()) > synced;
      if not excel_changed then
        n_skip := n_skip + 1;
      elsif app_changed and synced > '-infinity'::timestamptz then
        insert into public.sync_conflicts (tbl, row_id, sheet, app_row, excel_row) values ('records', rec.id, p_kind, to_jsonb(rec), r);
        n_conf := n_conf + 1;
      else
        update public.records set
          day = nullif(r->>'day', '')::date,
          status = coalesce(r->>'status', status),
          fields = coalesce(r->'fields', fields),
          note = coalesce(r->>'note', note),
          tent = coalesce(nullif(r->>'tent', ''), tent),
          updated_at = now(), updated_by = null
        where id = rec.id;
        insert into public.sync_rows (tbl, row_id, synced_at) values ('records', rec.id, now())
          on conflict (tbl, row_id) do update set synced_at = excluded.synced_at;
        n_upd := n_upd + 1;
      end if;
    elsif coalesce(r->>'client_name', '') <> '' then
      select p.id into pid from public.participants p where p.active and nullif(r->>'uid', '') is not null and p.uid = r->>'uid' limit 1;
      insert into public.records (kind, participant_id, client_name, uid, tent, day, status, fields, note)
      values (p_kind, pid, left(r->>'client_name', 160), left(coalesce(r->>'uid', ''), 60), left(coalesce(r->>'tent', ''), 20),
              nullif(r->>'day', '')::date, coalesce(r->>'status', ''), coalesce(r->'fields', '{}'::jsonb), left(coalesce(r->>'note', ''), 2000))
      returning id into new_id;
      insert into public.sync_rows (tbl, row_id, synced_at) values ('records', new_id, now());
      n_new := n_new + 1;
    else
      n_skip := n_skip + 1;
    end if;
  end loop;
  return jsonb_build_object('updated', n_upd, 'added', n_new, 'skipped', n_skip, 'conflicts', n_conf);
end $$;

-- App -> Excel: the connector takes a batch of pending changes (latest per row) and marks them sent.
create or replace function public.sync_take_outbox(p_limit int default 500)
returns table (tbl text, row_id uuid, action text, at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with batch as (
    select o.id from public.sync_outbox o where o.sent_at is null order by o.id limit greatest(1, least(p_limit, 5000)) for update skip locked
  ), marked as (
    update public.sync_outbox o set sent_at = now() from batch b where o.id = b.id
    returning o.tbl, o.row_id, o.action, o.at
  )
  select distinct on (m.tbl, m.row_id) m.tbl, m.row_id, m.action, m.at from marked m order by m.tbl, m.row_id, m.at desc;
  insert into public.sync_rows (tbl, row_id, synced_at)
    select distinct o.tbl, o.row_id, now() from public.sync_outbox o where o.sent_at = now()
    on conflict on constraint sync_rows_pkey do update set synced_at = excluded.synced_at;
end $$;

revoke all on function public.excel_apply(text, jsonb) from public, anon, authenticated;
revoke all on function public.sync_take_outbox(int) from public, anon, authenticated;
grant execute on function public.excel_apply(text, jsonb) to service_role;
grant execute on function public.sync_take_outbox(int) to service_role;

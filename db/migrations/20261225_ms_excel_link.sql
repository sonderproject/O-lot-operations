-- Live Excel link (owner, 2026-12-18: "test on another Excel doc first"). The Admin connects a
-- Microsoft work account and picks one workbook by its sharing link; the app then writes tracker
-- changes from sync_outbox into that workbook's own sheets and columns (lib/ops/excel-push.ts).
-- Only server code with the service key touches these tables (RLS on, no policies).

create table if not exists public.ms_link (
  id int primary key default 1 check (id = 1),
  account text,                 -- the Microsoft account the app edits as
  refresh_enc text,             -- refresh token, AES-GCM sealed with a key from MS_CLIENT_SECRET
  drive_id text, item_id text, file_name text, web_url text,
  connected_by uuid references auth.users (id), connected_at timestamptz,
  file_set_by uuid references auth.users (id), file_set_at timestamptz,
  cron_token text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  running_until timestamptz,
  last_run_at timestamptz, last_ok_at timestamptz, last_error text,
  last_report jsonb not null default '{}'::jsonb
);
insert into public.ms_link (id) values (1) on conflict do nothing;

-- Which sheet row an app entry was written to, per workbook (the sheets get no ID column).
create table if not exists public.excel_row_map (
  item_id text not null,
  record_id uuid not null,
  sheet text not null,
  ident jsonb not null,         -- name / UID / date as last written, to find the row again
  written_at timestamptz not null default now(),
  primary key (item_id, record_id)
);

alter table public.ms_link enable row level security;
alter table public.excel_row_map enable row level security;
revoke all on public.ms_link, public.excel_row_map from anon, authenticated;

-- Every 2 minutes: if a workbook is linked and tracker changes are waiting, ask the app to send them.
create extension if not exists pg_net;
create or replace function app_private.ms_tick() returns void language plpgsql security definer set search_path = '' as $$
declare l public.ms_link;
begin
  select * into l from public.ms_link where id = 1;
  if l.refresh_enc is null or l.item_id is null then return; end if;
  if not exists (select 1 from public.sync_outbox o where o.sent_at is null and o.tbl = 'records') then return; end if;
  perform net.http_post(
    url := 'https://olotopscmrcrs.vercel.app/api/ms/push',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-olot-cron', l.cron_token),
    timeout_milliseconds := 55000);
end $$;
revoke all on function app_private.ms_tick() from public, anon, authenticated;

select cron.unschedule('olot-excel-push') where exists (select 1 from cron.job where jobname = 'olot-excel-push');
select cron.schedule('olot-excel-push', '*/2 * * * *', 'select app_private.ms_tick()');

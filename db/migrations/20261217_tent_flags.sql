-- Tent flags (owner, 2026-12-17): "Needs clean-out" / "Needs replacement".
-- Everyone signed in sets a flag; only Lead/Admin clears it. A flagged or offline tent can't take a move-in.
-- Applied live as migrations "tent_flags" and "tent_flag_clear_opens".

alter table public.tents
  add column if not exists needs_cleanout boolean not null default false,
  add column if not exists needs_replacement boolean not null default false,
  add column if not exists flagged_at timestamptz,
  add column if not exists flagged_by uuid references public.profiles(id) on delete set null;

-- Block move-ins (intake or tent change) into a tent that isn't open or is flagged.
create or replace function app_private.check_tent_ready()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if new.tent_id is not null and new.active and (tg_op = 'INSERT' or new.tent_id is distinct from old.tent_id) then
    if exists (select 1 from public.tents t where t.id = new.tent_id and (t.status <> 'open' or t.needs_cleanout or t.needs_replacement)) then
      raise exception 'That tent is not ready for move-in' using errcode = 'P0001', hint = 'tent_not_ready';
    end if;
  end if;
  return new;
end $function$;

drop trigger if exists participants_tent_ready on public.participants;
create trigger participants_tent_ready before insert or update of tent_id on public.participants
  for each row execute function app_private.check_tent_ready();

-- Set or clear a flag. Clearing the last flag on an empty tent puts it back to open (ready for intake).
create or replace function public.set_tent_flag(p_tent uuid, p_flag text, p_on boolean)
 returns void language plpgsql security definer set search_path to ''
as $function$
begin
  if not app_private.is_member() then raise exception 'Sign in first'; end if;
  if p_flag not in ('cleanout', 'replacement') then raise exception 'Unknown flag'; end if;
  if not p_on and not app_private.is_lead() then raise exception 'Only a Lead or Admin can clear a tent flag'; end if;
  if p_flag = 'cleanout' then
    update public.tents set needs_cleanout = p_on where id = p_tent;
  else
    update public.tents set needs_replacement = p_on where id = p_tent;
  end if;
  if not found then raise exception 'Tent not found'; end if;
  if p_on then
    update public.tents set flagged_at = now(), flagged_by = (select auth.uid()) where id = p_tent;
  else
    -- Last flag cleared on an empty tent: it's ready for intake again.
    update public.tents set status = 'open' where id = p_tent and not needs_cleanout and not needs_replacement
      and not exists (select 1 from public.participants p where p.tent_id = p_tent and p.active);
  end if;
end $function$;

revoke all on function public.set_tent_flag(uuid, text, boolean) from public, anon;
grant execute on function public.set_tent_flag(uuid, text, boolean) to authenticated;

-- Data step (run once live): the 10 Site 2 tents marked "Cleanout" on the roster came in flagged.
-- update public.tents set needs_cleanout = true where site_code = 'S2'
--   and code in ('A19','C11','C18','E12','F9','F13','F14','G9','G12','H13');

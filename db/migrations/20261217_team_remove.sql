-- Admin removes a staff member and/or their login, keeping history (owner, 2026-12-16).
-- The login is blocked for good (no password, banned, signed out, email freed for a re-invite);
-- the profile row stays so past work (checks, tasks, handoffs, activity) still shows their name.
alter table public.staff add column removed_at timestamptz;
alter table public.profiles add column removed_at timestamptz;

-- A removed person's name can be used again for someone new.
drop index public.staff_name_unique;
create unique index staff_name_unique on public.staff (lower(full_name)) where removed_at is null;

create or replace function public.admin_remove_person(p_staff uuid, p_profile uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare linked uuid; today date := (now() at time zone 'America/Los_Angeles')::date;
begin
  if not app_private.is_admin() then raise exception 'Only an admin can remove people'; end if;
  if p_staff is not null then
    select profile_id into linked from public.staff where id = p_staff and removed_at is null;
    if not found then raise exception 'Staff member not found'; end if;
    p_profile := coalesce(p_profile, linked);
  end if;
  if p_profile = (select auth.uid()) then raise exception 'You can''t remove yourself'; end if;

  if p_staff is not null then
    update public.staff set active = false, removed_at = now() where id = p_staff;
    delete from public.staff_patterns where staff_id = p_staff;
    delete from public.post_assignments where staff_id = p_staff and day >= today;
    delete from public.coverage_events where staff_id = p_staff and day >= today;
    delete from public.invites where staff_id = p_staff;
    update public.tasks set active = false, updated_at = now() where assign_kind = 'person' and staff_ids = array[p_staff];
    update public.tasks set staff_ids = array_remove(staff_ids, p_staff), updated_at = now() where p_staff = any(staff_ids) and cardinality(staff_ids) > 1;
  end if;

  if p_profile is not null then
    update public.profiles set active = false, removed_at = now() where id = p_profile and removed_at is null;
    delete from public.invites where lower(email) = (select lower(email) from public.profiles where id = p_profile);
    delete from auth.sessions where user_id = p_profile;
    delete from auth.refresh_tokens where user_id = p_profile::text;
    delete from auth.identities where user_id = p_profile;
    update auth.users set encrypted_password = '', banned_until = 'infinity',
      email = 'removed-' || id || '@removed.invalid', updated_at = now() where id = p_profile;
  end if;
end $$;
revoke execute on function public.admin_remove_person(uuid, uuid) from public, anon;
grant execute on function public.admin_remove_person(uuid, uuid) to authenticated;

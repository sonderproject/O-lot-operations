-- Supply alerts (owner, 2026-12-18): an item marked Low or Out is an alert for Leads and Admins
-- (Alerts page + badge). A Lead/Admin taps "Ordered" (ordered_at/by); marking the item Good clears it.
alter table public.supplies add column if not exists ordered_at timestamptz;
alter table public.supplies add column if not exists ordered_by uuid references public.profiles(id) on delete set null;

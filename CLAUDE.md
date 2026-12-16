# O-lot Ops — project decisions

Owner is the shelter's incoming program manager. Built on their own initiative (no org approval yet; leadership is open to it). Owner uses it solo first, then rolls out to staff.

## Scope (decided 2026-12-16)
- Replace the messy Excel tracking sheets for shelter operations and staff assignments. Team chat stays for general communication.
- Core modules: schedule / open shifts, shift handoff, tents & occupancy, checklists / tasks. Exact fields come from the org's Excel sheets.
- Stack stays: Next.js + Supabase (existing public site + invite-only login).

## Client data rules
- Store only: full name, tent number, UID. No birthdays, medical, or other vital info.
- Client data is staff-only (logged-in), never on public pages.

## Devices
- Staff use work phones that stay on site (not taken home). Design mobile-first; logins must be per person and not stay signed in across shifts.

## Reference repo
- `sonderproject/SonderThreads` (Surfdesk) is READ-ONLY inspiration for auth, roles and security. Never change, commit or push anything there.

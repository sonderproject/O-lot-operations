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

## Later (owner wants, not now)
- Sync to the org's Excel files: when staff update the app, the matching Excel sheets update automatically (one-way, app → Excel; the app stays the source of truth). Possible via Microsoft Graph if the files live in OneDrive/SharePoint; likely needs the org's IT to approve an app connection. Fallback with no IT needed: "Download as Excel" in the same layout as the current sheets.

## Accounts and security (approved 2026-12-16)
- Roles: **Admin** (program manager: everything, invites, exports), **Lead** (shift leads, shelter coordinators: daily posts, coverage, tent moves, all handoffs), **Staff** (shelter staff, case managers: own shifts, today's posts, tasks, wellness checks, handoffs).
- Invite-only, no public sign-up; deactivating a person cuts access at once.
- Security modeled on Surfdesk: row-level security on every table; one source of the signed-in user (`requireUser()`); 30-min idle auto-lock plus sign-out at shift end; face/fingerprint unlock (Supabase passkeys); sign-in code required for Admins; new-device sign-in email; activity log of every change; Admin-only exports, logged; bot check + rate limits on login; security headers; client info never in notifications, emails or URLs.
- Left out on purpose: owner command center, AI features, 30-day stay-signed-in, marketing pieces.

## Phase 1 build (2026-12-16)
- Built: accounts + roles, staff list, weekly schedule, coverage calendar, daily post board, shift handoff, activity log; real data imported from the org's sheets (`scripts/import/`, report in `docs/import-report.md`).
- Shelter time is America/Los_Angeles. Shifts: 1st 6:30a–3p, 2nd 2:30p–11p, 3rd 10:30p–7a (3rd belongs to the day it starts).
- Minimum staff per shift defaults 3/3/2 (a guess; editable in Team). Site V is on (can be turned off in Team).
- Deferred: passkeys (face/fingerprint), new-device sign-in email and bot check (need a live domain, email provider and Cloudflare Turnstile).
- Supabase refuses a sign-in code if the challenge and verify come from different IPs; `lib/ops/mfa.ts` retries. The cloud test sandbox rotates IPs, so admin code setup can't be tested there — test it on the live site.
- Next phases: 2 = tents & wellness checks (missed bed check counter); 3 = checklists, hourly rounds photos, laundry log.

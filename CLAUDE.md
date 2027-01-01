# O-lot Ops — project decisions

Owner is the shelter's incoming program manager. Built on their own initiative (no org approval yet; leadership is open to it). Owner uses it solo first, then rolls out to staff.

## Scope (decided 2026-12-16)
- Replace the messy Excel tracking sheets for shelter operations and staff assignments. Team chat stays for general communication.
- Core modules: schedule / open shifts, shift handoff, tents & occupancy, checklists / tasks. Exact fields come from the org's Excel sheets.
- Stack stays: Next.js + Supabase (existing public site + invite-only login).

## Client data rules
- Store only: full name, tent number, UID. No birthdays, medical, or other vital info.
- Client data is staff-only (logged-in), never on public pages.
- Exception (owner, 2026-12-16): the copied shift handoff for Microsoft Teams may include participant full names with tent numbers.
- Exception (owner, 2026-12-16): the roster workbook's trackers come into the app, staff-only and logged: Services Provided + Micro-Services Log, CM Appointments, Housing Tracker, Participant Grievances, Exits history (reason, suspension time), Treatment (primary need, assigned staff), Income tracker (income source, benefits, WRP). Owner accepted the privacy risk. Wi-Fi passwords stay OUT of the app.
- Clarity notes (owner, 2026-12-16): every tracker entry has "Generate note for Clarity": a short objective note (name, Clarity UID, date, category, what was done, status / next step, in the style of the Post Reference Matrix examples), editable, then "Copy" to paste into Clarity. Each copy is logged.

## Devices
- Staff use work phones that stay on site (not taken home). Design mobile-first; logins must be per person and not stay signed in across shifts.

## Reference repo
- `sonderproject/SonderThreads` (Surfdesk) is READ-ONLY inspiration for auth, roles and security. Never change, commit or push anything there.

## Excel sync (owner, 2026-12-17: two-way, "build the back end now, connect it later")
- Goal: editing the app or the org's Excel sheets updates the other automatically. Backend built now; the live Microsoft connection (Graph, likely needs IT approval) comes later. Where the files live is not known yet.
- Until connected: "Download as Excel" in the same layout as the current sheets stays the fallback.
- Built 2026-12-17 (`db/migrations/20261217_excel_sync.sql`, `lib/ops/excel-map.ts`, `app/api/sync/excel/route.ts`): every change to records, participants, tents and supplies is queued in `sync_outbox`; `sync_take_outbox()` hands batches to the future connector. Excel → app covers the tracker sheets (one per Records kind, exactly the sheet's own columns; see the Excel-priority rule below) through `excel_apply()` (server key only). A row edited on both sides since the last sync is not overwritten: it goes to `sync_conflicts`, and Admin settles it on Activity ("Keep app version"). Edits from Excel are not queued back (no echo). The endpoint stays off until `EXCEL_SYNC_SECRET` (32+ characters) and the server key are set in Vercel; calls are signed (HMAC, 5-minute window).
- Not covered yet: roster/tent and supply edits made in Excel coming back into the app (app → Excel is queued for them).
- **Excel is the priority (owner, 2026-12-18):** never change the sheets' layout, wording, columns, setup or formulas; never invent tent numbers or any data. The sync only adds or updates the tracked data (client info, dates, tent numbers, UIDs…) in the existing columns. So no helper columns: the earlier "App ID" / "Last changed" columns were dropped; the connector keeps which app entry a sheet row is on the app side (`rowKey()` in `lib/ops/excel-map.ts`: kind + UID + date + tent + client) and sends it as `app_id`. Exports and the sync keep the sheets' own wording (e.g. "Tent"), even where the app says "Bed".
- How it should run once connected (plan, not built): Microsoft Graph change notifications on the folder/drive holding the sheets tell the app within minutes that a file changed; the app then reads only the changed rows (Graph delta + workbook API) and writes app changes cell by cell, never whole sheets. A backup check every 15–60 minutes catches missed notifications. Needs the files in OneDrive/SharePoint and IT approval for the Graph app.
- Tracker entries keep the name and tent from when they were written (like the sheets).

## Speed, navigation, input (owner, 2026-12-17)
- Optimize: faster loading, very user friendly, organized navigation, dropdowns wherever answers repeat, modeled on Surfdesk.
- Phone bottom tabs by role: shelter staff (operations) Today, Tasks, Map, Tents; case managers Today, Tasks, Wellness, Map; Admin Today, Tents, Map, Records. Everything else in a Menu sheet. Leads use the operations tabs (assumption, not confirmed).
- Dropdown choice lists: Admin only adds or changes them (Team → Dropdown choices; `public.choices`, first filled from answers already in the sheets). Every dropdown also has "Other" to type a new answer. Staff fields (Assigned to, Staff referring, Case manager) pick from the staff list. New tracker entries start on today's date with the person adding it as the staff member; the client is found by typing a name, tent or UID.
- "Tents" page and tab renamed **Roster** (owner, 2026-12-17; single tents are still "Tent A1").
- Every list has a search box (owner, 2026-12-17: "everything needs a search function"); it filters on the phone (`components/ops/FilterList.tsx`). The Menu has a jump-to search for tents, clients and pages. Coverage (a calendar) has none.

## Accounts and security (approved 2026-12-16)
- Roles (revised by owner 2026-12-16, modeled on Surfdesk): staff do the everyday work. **Staff** and **Lead** see everything else and add/change posts, shift notes and supplies. **Shift handoffs are Lead and Admin only** (owner, 2026-12-16): staff don't see the Handoff tab, handoffs on Today, or handoff data (enforced in the database). **Admin** has full access and is the only one who changes coverage (call-outs, covers, PTO), sees the activity log (who did what) and manages people, invites, schedules and shift settings.
- Invite-only, no public sign-up; deactivating a person cuts access at once.
- Admin adds, changes and removes staff and logins on Team (owner, 2026-12-17). Remove keeps history: the login is blocked for good and the email freed for a re-invite; the person leaves the staff list, the schedule and posts from today on, and task assignments (a task left with nobody is turned off); past work keeps their name (`public.admin_remove_person`). Admins can't remove themselves.
- Site map has its own Map tab in the menu (owner, 2026-12-17).
- Security modeled on Surfdesk: row-level security on every table; one source of the signed-in user (`requireUser()`); 30-min idle auto-lock plus sign-out at shift end; face/fingerprint unlock (Supabase passkeys); new-device sign-in email; activity log of every change; exports open to everyone signed in (owner, 2026-12-16), PDF / Excel / CSV, every export logged; bot check + rate limits on login; security headers; client info never in notifications, emails or URLs.
- Left out on purpose: owner command center, AI features, 30-day stay-signed-in, marketing pieces.

## Phase 1 build (2026-12-16)
- Built: accounts + roles, staff list, weekly schedule, coverage calendar, daily post board, shift handoff, activity log; real data imported from the org's sheets (`scripts/import/`, report in `docs/import-report.md`).
- Shelter time is America/Los_Angeles. Shifts: 1st 6:30a–3p, 2nd 2:30p–11p, 3rd 10:30p–7a (3rd belongs to the day it starts).
- Minimum staff per shift defaults 3/3/2 (a guess; editable in Team). Site V is on (can be turned off in Team).
- No sign-in code (authenticator app) anywhere: owner removed it 2026-12-16. Don't add it back unasked.
- Deferred: passkeys (face/fingerprint), new-device sign-in email and bot check (need a live domain, email provider and Cloudflare Turnstile).
- Supplies tracker (added 2026-12-16, `/ops/supplies`): everyone signed in adds, counts (− / +), edits, hides and restores items; participant and operational supplies kept separate (org rule); per item: site, where it's kept, unit, count, low-stock level; changes in the activity log.
- Next phases: 2 = tents & wellness checks (missed bed check counter); 3 = checklists, hourly rounds photos, laundry log.

## Phase 2: tents & wellness (decided 2026-12-16)
- Tier II = Site 2 (S2), Tier V = Site V (SV). Roster imported from the org's Resident Roster (tent, full name, Clarity UID only; Wi-Fi, exit reasons, suspensions and high-needs lists never stored).
- Wellness rounds: morning 10–11 am, evening 6:30 pm. One tap per person: Here / Not here / Locked. Optional note is tent condition only, no health or ADL details.
- Missed checks: 2 in a row = flagged (replaces Site 2 whiteboard); 3+ = alert to Lead/Admin to follow up; Locked doesn't count either way; resets when present.
- Intake, edits and tent moves: all staff (owner, 2026-12-16). Exits/removals, tent offline/open, marking alerts followed up: Lead and Admin only.
- Tent flags (owner, 2026-12-17): "Needs clean-out" and "Needs replacement". Everyone sets a flag; only Lead/Admin clears it (`public.set_tent_flag`). Clearing the last flag on an empty tent puts it back to Ready. A flagged or offline tent can't take an intake or a move (database trigger). The roster's 10 "Cleanout" tents came in flagged.
- One tent logic for everything (`lib/ops/tent-state.ts`): Occupied / Ready for intake / Needs work / Offline. Today (everyone) and Tents show "X of Y tents available" plus occupied, clean-out, replacing, offline per site; "New intake" (Today and Tents) lists only Ready tents. The printed wellness roster doesn't show flags (owner's choice).
- Site map is a copy of the roster's Excel Map tab (owner, 2026-12-17: "very similar"): same positions, tent numbers above each tent (Site 2 1–178, Site V 180–226), "Safe Sleep II / V" + date box, "1 P / 1 A", R R = ready (green), X X = not operational (yellow), landmarks (toilets & handwash, storage, office, fire points…) from `lib/ops/map-sheet.ts`, plus orange CO / RP for clean-out / replacement and dots for 2 / 3+ missed checks. Fit / zoom buttons for phones.
- Map look (owner, 2026-12-17: "more premium, modern"): layout stays exactly the sheet's; drawn as a modern site plan: dotted lot surface, rounded tent tiles (people / pet icons, green ✓ ready, striped yellow not operational, orange CO / RP), icon cards per landmark, red fire-safety badges, blue title card with the date, light and dark mode. Map is light by default with a Light / Dark mode button (each phone remembers it), a Full screen button, and a map window that fills most of the screen (wider than other pages on computers) (owner, 2026-12-17).
- Clickable site map (owner, 2026-12-16): built from the roster's Map sheet layout; tap a tent to see who's in it.
- Uploads (owner, 2026-12-16): blank form templates on Forms, plus signed/filled forms attached to a client; private storage, signed-in only.
- Forms (`/ops/forms`): printable daily wellness roster per site. Declutter and TOS/exit notices: waiting on the owner's templates.

## Records, exports, uploads, map (built 2026-12-16)
- `/ops/records`: one `records` table for every tracker (kind: service, appointment, housing, grievance, treatment, income, exit, suspension); kind fields defined in `lib/ops/records.ts`. Imported 1,317 rows from the roster workbook (`scripts/import/trackers_to_sql.py`; client data loaded via the API, never committed). Suspensions tab's client list came in too (owner said "everything except Wi-Fi").
- Everyone adds/edits tracker entries; exits and suspensions are Lead/Admin; removing is Lead/Admin (RLS). A Lead/Admin exit on a tent page also adds a Records → Exits entry.
- Search on lists filters on the phone, so names never go into URLs. Record and file links use ids only.
- Exports: `/ops/export?list=…&format=pdf|xlsx|csv` (exceljs + pdfkit, Surfdesk's pattern); "Export everything" on Forms; logged in `access_log` (also Clarity note copies and file downloads), shown to Admin on Activity.
- Uploads: private bucket `ops-files`, files go phone → storage via signed upload URL, 10 MB max, PDF/Word/photos; download via `/ops/files/[id]` (60-second signed link, logged).
- Site map `/ops/tents/map` from `lib/ops/map-layout.ts` (generated from the Map tab, codes only). Animals per tent: everyone sets the count.
- Blank forms: Lead/Admin can Change (rename, or replace the file with a new version) and Remove (owner, 2026-12-17).
- Blank forms have Print and Send buttons (owner, 2026-12-16). Print opens PDFs/photos in the browser; Send opens the phone's share menu with the file. Blank forms only: signed client forms never get Send. Both are logged. Notices are stored as PDF (the tent replacement notice was converted from Word).
- Reference (`/ops/forms/reference`): suspension policy + post quick reference, from `lib/ops/reference.ts`.

## Tasks (decided 2026-12-16, built `/ops/tasks`)
- One shared Tasks board for the day that everyone sees: who's assigned what, plus general tasks for everyone.
- Lead and Admin add, assign, change and delete tasks. Staff can't change tasks but can comment on any task and check off tasks assigned to them.
- Assign to a person, a shift, or everyone. Daily/weekly repeating tasks allowed.
- Model on Surfdesk's tasks (read-only reference).
- Staff check off person tasks assigned to them and tasks for a shift they are working (today only). "Everyone" tasks are checked off by Lead/Admin. Each person sees "My tasks" on the board and on Today; checking off there shows on the board with who and when.
- Task check box shows the tick the moment it's tapped and ignores repeat taps until saved (2026-12-17 fix: on slow phones a second tap was undoing the first).
- Tasks have an optional time; the board sorts each shift by time (3rd shift wraps past midnight), untimed tasks last.
- Loaded from the org's reset docs (2026-12-16): Lead/Shelter Coordinator reset → daily and weekly tasks per shift. Case Management reset → the shared CM daily schedule (5 tasks).
- One task, several people (owner, 2026-12-16): don't duplicate a task per person; a person task lists every assignee by name (`tasks.staff_ids`). The 5 CM tasks are one each, assigned to Gio, Jordan and Julie, every day. Any listed person can check it off. CMs' specialty duties are NOT in the system (owner: they already know them). Leads/Admins edit or remove any of these on the board.

## Handoff for Teams (decided 2026-12-16)
- Handoffs are still posted in Microsoft Teams; the app's Handoff page (Lead/Admin only) builds the text. Fields: incidents/events, important notices & changes, equipment checklist: Radios, Keys, Phones, each "All in" or "Missing", plus a note for what is missing and who has it, other notes, follow-ups.
- "Generate handoff for Teams" adds data for the chosen day + shift: roster changes in the shift window (move-ins, moves, exits, with names), wellness & tent counts, missed 2+/3+ (tent + name), tasks done / not done. Editable, then "Copy for Teams". "Save handoff in the app" keeps a copy.
- Roster changes come from `public.handoff_roster_changes()` (security definer, Lead/Admin only, max 12-hour window); the advisor warning about it is expected.

## Admin control panel (owner, 2026-12-17; built 2026-12-18)
- Light / Dark button for the whole app in the top bar.
- Admin control panel: upload and manage documents and notices. TOS (exit) notices are Admin only to print and serve; other notices (e.g. declutter) any staff can print.
- TOS notice is the org's legal / city template: the app fills in the client info and reason, then it's printed and signed by hand. Layout and wording must stay exactly as the template.
- Extras chosen: notice deadlines on Today, sign out a person's phone remotely, a copy of each served notice saved on the client's file.
- Accounts: Admin changes a person's role. No per-person permission switches.
- Leads (owner, 2026-12-17): Leads can NOT exit or suspend clients (Admin only). Leads keep handoffs, clearing tent flags, tasks and the rest.
- Invites (owner, 2026-12-17): each staff member gets an Invite button; Admin types the email; the app opens the Admin's own email app with a personal sign-up link (plus Copy link). No automatic app email for now.
- Today shows tasks due in the current 2-hour window plus overdue ones ("See all" for the rest). Colours: dark teal blue = coming up, orange = due now / late, forest green ✓ = done. "Everyone's tasks" renamed "Today's tasks".
- Auto-complete (owner, 2026-12-17): Admin picks which tasks complete themselves (Admin panel); daily tasks are auto by default and tick green once their time has passed, marked "Auto". Every task keeps its tick box (owner, 2026-12-18): an auto-ticked box can still be tapped to record who did it. Untimed: end of their shift; untimed Everyone/person tasks: end of day (assumption).
- Also chosen: "Since your last shift" on Today (intakes, exits, tent flags, posts since last sign-in) and "Skip today" on a repeating task (Lead/Admin).
- Built (`db/migrations/20261218_admin_panel.sql`, `/ops/admin`): Documents (TOS / notices / forms / other; TOS files live under `tos/` in storage, Admin only by RLS), "Fill-in spots" editor (`/ops/admin/fields/[id]`, pdfjs) and fill page (`/ops/forms/fill/[id]`, pdf-lib draws the values on the template, never changes its wording); each filled notice is saved on the client's file and in `notice_serves` (deadline = served + deadline days), shown on Today and Records → Notices served. Tasks auto-complete list. Accounts: role, active, "Sign out on all devices" (`admin_sign_out`, checked by `app_private.token_ok` and `requireUser`), invites, remove login.
- Invites use a token in the link (`invites.token`, `/join?email=…&t=…`); a sign-up without a valid token or Supabase invite gets no profile. Needs Supabase "Confirm email" OFF (default Supabase email only reaches the project team).

## Roster, wellness, look (owner, 2026-12-18)
- Roster export: Animals sits next to Tent, with the total in the header; rows highlighted: offline yellow (#FFF2B3), needs clean-out orange (#FFD3A8), in Excel, PDF and on the Roster page. PDF export needs pdfkit's `js/standard-fonts` traced in `next.config.mjs` (it broke live without it).
- Wellness round (`components/ops/WellnessBoard.tsx`): sticky progress bar (Here / Not here / Locked counts), "Next" jumps to who's left, "Hide checked", "Rest here" per row marks everyone left in that row as Here after a confirm (`saveRestHere`, never overwrites a check), "This round's follow-ups" list, and a "Where do the checks go?" note. Checks save to `wellness_checks` (who + time) and feed missed-check flags, Today, the handoff, tent pages and the Wellness export.
- Look: Sonder Studio style from Surfdesk's design system with the owner's teal / forest / orange: soft card shadows, frosted top bar and tabs, a time-of-day sky card on Today (greeting + 4 live counts), tinted icon on each section (`components/ui/SectionHead.tsx`), avatars for staff (`components/ui/Avatar.tsx`), small motion (respects reduced motion).

## Ease of use, professional look, resources (owner, 2026-12-18)
- Users: some staff aren't tech savvy. Least friction possible; never remove existing features.
- Wellness bulk: "All here" / "Rest here (n)" per row, "Select several" (tap people or "Select row", then Here / Not here / Locked from the bottom bar), and Undo for 12 seconds after any bulk change instead of "are you sure?" pop-ups (`setChecks`; staff may delete their own check within 15 minutes, `db/migrations/20261219_wellness_undo.sql`).
- Look: professional, not playful. Square-ish corners (6px cards, 4px buttons/inputs, 3px tags), Public Sans font (OFL, `@fontsource-variable/public-sans`), divider lines under section headings, plain teal header band on Today (no sky art).
- Areas, each with its own colour: Daily (teal), Shelter (forest), Clients (navy), Staff (orange), Admin (slate). The area bar under the top bar shows "Area / Page" plus one plain line on what the page is for (`NAV[k].hint` in `lib/ops/nav.ts`); phone tabs have dividers and a coloured bar on the open tab; Menu groups use the same colours.
- Resources: the app started as the San Diego referral directory (public `/directory`, tables `directory_sections` / `directory_items`, 21 sections, 248 entries). It's also in the staff app at `/ops/resources` (Clients group, Menu quick add "Find a resource") with the same fuzzy search and Print; Admin edits entries at `/ops/resources/edit` (changes show on the public directory too). The public site's `/resources` library (`resources` table) is separate and empty.

## Liquid glass look (owner, 2026-12-18: "inspiration from Apple, Google, liquid glass, very premium")
- Replaces the sharp-corner pass (last block in `app/globals.css`): frosted translucent cards over a soft colour backdrop, floating glass top bar, area bar and phone tab bar, capsule buttons/tags, solid colour icon tiles (iOS style), time-of-day gradient header on Today, system font (SF on iPhone, Roboto/system on others, Public Sans fallback). Respects "reduce transparency".
- Today: every card has its own colour (`card tone tone-X`): handoff gold, tasks teal, notice deadlines red, since last shift plum, tents forest, wellness navy, on shift orange, posts rose, my shifts slate (tinted card, coloured top line, icon tile and title).

## Bed vs Tent, Team Guide, data check (owner, 2026-12-18)
- **"Bed" is the city term for the space** (owner): app screens say Bed for the number, availability, intake, moves, roster, map pop-ups, search, Clarity notes and the Teams handoff ("Bed A1", "X of Y beds available"). **"Tent" stays for the physical tent's condition**: Tent condition, needs clean-out / replacement, tent notes. URLs and database names stay `tents`. Excel/CSV/PDF exports, the sync and the printed wellness roster keep the org's own wording ("Tent").
- **Team Guide** (`/ops/guide`, Menu → Staff; tables `guide_sections` / `guide_items`): staff-only internal page. Sections: Staff expectations, Case manager expectations, Operational expectations, About the shelter: keep in mind, Operational needs, Rules. Everyone signed in reads and searches it; Admin only adds, changes, renames and removes. Starts empty: the owner will upload the org's documents later (don't invent content). Changes are logged.
- Data check 2026-12-18: one source of truth per area; staff pages are rendered fresh on every visit. Tested end to end: intake, tent flags, wellness checks and exits show on Today, Roster, Wellness, bed page, Records → Exits, the exports and the Excel queue. Resource directory edits are now in the activity log too. Not queued for Excel: wellness checks and tasks (no matching org sheet known yet).

## Serious look (owner, 2026-12-18: "font still childish… sharper pointier edges… serious tones… easy to read… I like the font Claude uses")
- Last block in `app/globals.css` ("Serious pass") overrides the liquid glass: Claude-style free fonts, Source Serif 4 for headings and Inter for all text (`@fontsource-variable/*`, OFL); Claude's own fonts are licensed, not used. 4px cards / 3px buttons / 2px tags, solid white cards with hairlines (glass only on the top bar), neutral ink palette, darker muted text for reading, docked square tab bar, one solid dark-teal band on Today. Today cards keep their own colour as a top rule + icon; titles stay ink.
- The org's Excel files live in SharePoint (owner, 2026-12-18); connecting and testing them comes later.

## Impact + daily bed report (owner, 2026-12-18)
- `/ops/impact` (Menu → Daily): what the team has done, to motivate and to show leadership/the city. No client demographics, no "where we're lacking". Periods: this week, this month (default), last month, last 30 days, this year, all time, or a custom range.
- Counts come from `public.impact_counts(from, to)` (security definer, staff-only): services (by category), CM appointments, housing, treatment, income, grievances resolved, exits to housing, people helped, intakes, clean-outs done, tents replaced, beds reopened, wellness checks/rounds, tasks done (Auto ticks not counted), average people housed. Activity-log metrics start 2026-12-16.
- Daily bed report: `bed_snapshots`, taken hourly by pg_cron (`olot-bed-snapshot`, `app_private.take_bed_snapshot()`, same rules as `lib/ops/tent-state.ts`); first snapshot 2026-12-18. Everyone sees it and exports it (`list=beds`).
- Impact export (PDF / Excel, `list=impact`) is Admin only; both exports need a date range and are logged.

## Weak signal (owner, 2026-12-18)
- Wellness taps (single, bulk, Undo) and task ticks that can't reach the server are kept on the phone (`lib/ops/offline-queue.ts`, localStorage, ids only, one queue per login) and sent by `components/ops/OfflineSync.tsx` when the signal is back (reconnect, app back on screen, every 20 s, or "Send now"). A yellow bar says how many are waiting; the wellness bar and the dashed tick box show it too. A newer tap replaces an older waiting one. A waiting change the server refuses (day passed, person exited, not yours) is dropped and staff are told to redo it. Pages themselves still need signal to open.
- Task ticks save without a page reload (`tickTask`); the old form post stays as the no-JavaScript fallback.

## Rounds and laundry log (owner, 2026-12-18; phase 3)
- **Rounds are switched OFF (owner, 2026-12-18):** staff already log rounds in Teams, so no extra work for them. Hidden from the Menu, quick add and search; the page, photo link and saving all refuse while `ROUNDS_ON` is false in `lib/ops/features.ts` (kept for later or another shelter; flip it to bring it back).
- **Rounds** (built, off; `/ops/rounds`): site, All clear / Something to report (a note is required for a report; site condition only, no client health details), optional photo from the phone camera. Photos go to the private `ops-files` bucket under `rounds/` and open through `/ops/rounds/photo/[id]` (60-second signed link, logged). The page lists the last 24 hours and when the last round was. Staff remove their own rounds; Lead/Admin any. Table `site_rounds`.
- **Laundry** (`/ops/laundry`, quick add "Laundry drop-off"), following the reset doc (drop-off 3:00–3:15 pm, name on the bag, max 15 items, washed in the evening, handed out the next day): log a drop-off (client picker, items, note) → Washed → Handed out, with undo steps; bags still in the trailer 3+ days are flagged "tell your lead". The name, UID and bed are kept as they were at drop-off. Everyone logs; Lead/Admin remove. Table `laundry`.
- Both are in the activity log and on Impact (site rounds logged, laundry bags handed out). Not queued for Excel (no matching org sheet known).

## Phone thumb layout (owner, 2026-12-18: "bottom nav bar gets cut off… think of hand placement, the thumb")
- `viewport-fit=cover` (`app/layout.tsx`) so iPhones report the home-bar space; the docked tab bar pads below itself by at least 10px or the home bar, whichever is bigger (`--tabs-safe`). Tabs are 62px tall, 24px icons, 12.5px bold labels; page bottoms, the wellness bulk/undo bars and the Menu sheet all clear the bar. Small buttons are at least 44px tall on phones; tick boxes 36px. Last block in `app/globals.css` ("Thumb pass"). Keep main actions low on the screen where the thumb rests.

## Supplies: Good / Low / Out (owner, 2026-12-18)
- Staff tap **Good / Low / Out** per item (`components/ops/SupplyStatus.tsx`, `setSupplyStatus`); "Needs ordering" at the top lists Out then Low with who and when. Counting (− / +), low-at level, edit and hide stay under "Count or edit" (optional).
- Items and groups come from the org's Weekly Tool Inventory Form (`db/migrations/20261223_supplies_status.sql`): Staff items 28, Maintenance items 28, Client items 27, in the form's order ("Other" lines not loaded; add items on the page). Old participant/operational types still work for items that use them. Export has Group and Status.

## Alerts (owner, 2026-12-18)
- `/ops/alerts` (Menu → Daily), Lead and Admin only (staff get 404). Lists supplies staff marked Low or Out (Out first, who and when). "Ordered" moves an item to "Ordered, waiting" (undo button); it clears when staff tap Good (`markOrdered`, `supplies.ordered_at/ordered_by`, `db/migrations/20261224_supplies_ordered.sql`).
- Badge with the open count on Menu and the Alerts item, plus a red card on Today for Lead/Admin. In-app only: no phone push or email notifications.

## Moving a client to another bed (owner, 2026-12-18)
- Two places, anyone signed in: the Map pop-up (tap a bed → **Move** next to the person → pick a bed, grouped by site → **Move here**, no page change) and the bed page (the Move picker and button show under each person, no fold-out). Shared server action `moveClient` (`lib/ops/move-actions.ts`); the bed page keeps its form post. Same rule as before: only open beds whose tent isn't flagged (database trigger too). The move shows on Today, the handoff, Roster, Map and the activity log.
- There is no separate client profile: a client's page is their bed page.
- Noted 2026-12-18: all 47 Site V beds are marked offline and empty, so none can be moved into until a Lead/Admin opens them.

## Excel link (built 2026-12-19; waiting on Microsoft setup)
- Admin → Excel link (`/ops/admin/excel`): Connect Microsoft (delegated sign-in as the Admin, `app/api/ms/*`, `lib/ops/ms-graph.ts`; refresh token sealed with a key from `MS_CLIENT_SECRET`), paste the workbook's sharing link, then changes go out every 2 minutes (pg_cron `olot-excel-push` → `/api/ms/push`, checked by `ms_link.cron_token`) or with "Send now". Tables `ms_link`, `excel_row_map` (server key only). Needs `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_TENANT` (Directory/tenant ID; default "organizations") and `SUPABASE_SERVICE_ROLE_KEY` in Vercel.
- Owner wants it tested on a copy of the workbook first (2026-12-18).
- Rules (`lib/ops/excel-write.ts`, `lib/ops/excel-sheets.ts`, mirrors the importer's sections and headers): only cells under headers the app knows, one cell at a time, never a formula cell. New entry → its section's next empty row, else a new row of that section's Excel table, else a note "no empty row left" (stays queued). App edit to a row already in Excel → only the cells the app changed (before/after from the activity log); a cell changed in Excel too keeps Excel's value and is listed. Edit whose row can't be found → listed, never a second copy. Removals listed, never deleted. Roster and supplies changes stay queued (not mapped yet).
- Tested 2026-12-19 against the real workbook's layout with a stand-in for Microsoft (12 cases; re-sending all 1,318 entries writes nothing); unit tests in `scripts/ops.test.mts`. Not yet tested against Microsoft itself: needs the owner's setup.

## Clean-outs and bed turnover (owner, 2026-12-19)
- Decided: when an exit leaves a bed empty, the tent is flagged "Needs clean-out" automatically (not built yet). A clean-out waiting 2+ days counts as overdue.
- "Bed turnover" page (list of waiting clean-outs / replacements with days waiting, overdue on Alerts, Done button, turnaround time on Impact): proposed, owner said "not now".
- Today flags store no time; days waiting would come from the activity log or a new `flagged_at` column.

## Service Item Tracker (owner, 2027-01-01)
- Replaces the paper sheet of who got sleeping bags, jackets, tarps etc. Name: "Service Item Tracker" (not "handouts"). `/ops/items`, Menu → Clients, quick add "Give an item".
- One list per item (commas start several at once). A list is the roster in bed order: **Give**, +1, Undo, "Still needs / Got one / Everyone", search. "Did they get one?" looks a person up across all lists; the bed page has "Service items".
- Each handout also makes a Services entry (Basic Needs / Hygiene / Food, Provided), so it counts on Impact, exports and the Excel queue (`db/migrations/20261226_service_items.sql`: `item_lists`, `item_given`).
- Everyone starts lists and gives; undo by the same person within 24 h, or Lead/Admin; Lead/Admin close lists; only empty lists can be removed. Every handout is to someone on the roster. Needs signal (no offline queue).

## Handover (owner, 2027-01-01)
- The owner is leaving the company. Finish the app so leads and staff run it without the owner's help.
- The team still tracks in Excel: everything on the sheets needs to update automatically (not done: Microsoft setup is outstanding, roster and supplies aren't mapped, and edits typed in Excel don't come back to the app).
- Decided (2027-01-01): owner's last day is Thursday 2027-01-14. Admins after that: director Jackie (not tech savvy, keep everything simple) and the owner's replacement (not hired or named yet).
- Excel: owner makes a copy of the latest roster; that copy is the one used from then on, kept under Jackie's Microsoft account, and the app connects to it.
- Open: the employer hasn't confirmed it takes over the app; it runs in the owner's own hosting, database and code accounts.
- Excel test (2027-01-01): try it first with the owner's own work account on a copy in their OneDrive. The app now asks Microsoft for `Files.ReadWrite` only (was `.All`), so the workbook must be in the connected account's own OneDrive.

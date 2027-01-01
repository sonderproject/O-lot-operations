import { ROUNDS_ON } from "@/lib/ops/features";

// Navigation model (owner, 2026-12-17): the four phone tabs depend on the person's role,
// everything else sits in the Menu, grouped. One list drives the phone tab bar, the Menu
// sheet and the computer top bar, so they never disagree.

export type NavKey = "today" | "tasks" | "posts" | "handoff" | "wellness" | "tents" | "map" | "supplies" | "records" | "forms" | "schedule" | "coverage" | "team" | "activity" | "admin" | "resources" | "guide" | "impact" | "rounds" | "laundry" | "towels" | "alerts" | "items";
export type NavArea = "daily" | "shelter" | "clients" | "staff" | "admin";
export type NavItem = { key: NavKey; href: string; label: string; area: NavArea; hint: string };
export type NavWho = { admin: boolean; lead: boolean; position: "shelter_staff" | "case_manager" | null };

export const NAV: Record<NavKey, NavItem> = {
  today: { key: "today", href: "/ops", label: "Today", area: "daily", hint: "What needs you this shift" },
  tasks: { key: "tasks", href: "/ops/tasks", label: "Tasks", area: "daily", hint: "Today's tasks. Tick the box when one is done" },
  posts: { key: "posts", href: "/ops/posts", label: "Posts", area: "daily", hint: "Who is on which post this shift" },
  handoff: { key: "handoff", href: "/ops/handoff", label: "Handoff", area: "daily", hint: "Write the shift handoff for Teams" },
  wellness: { key: "wellness", href: "/ops/wellness", label: "Wellness", area: "shelter", hint: "Check on every client: Here, Not here or Locked" },
  tents: { key: "tents", href: "/ops/tents", label: "Roster", area: "shelter", hint: "Every bed and who is in it" },
  map: { key: "map", href: "/ops/tents/map", label: "Map", area: "shelter", hint: "Site map. Tap a bed to see who is in it" },
  rounds: { key: "rounds", href: "/ops/rounds", label: "Rounds", area: "shelter", hint: "Log each site round with a photo" },
  laundry: { key: "laundry", href: "/ops/laundry", label: "Laundry", area: "shelter", hint: "Bags dropped off, washed and handed out" },
  towels: { key: "towels", href: "/ops/towels", label: "Towel checkout", area: "shelter", hint: "Towels and washcloths out at the shower post" },
  supplies: { key: "supplies", href: "/ops/supplies", label: "Supplies", area: "shelter", hint: "Tap Good, Low or Out for each item" },
  records: { key: "records", href: "/ops/records", label: "Records", area: "clients", hint: "Services, appointments, housing and other trackers" },
  forms: { key: "forms", href: "/ops/forms", label: "Forms", area: "clients", hint: "Print forms, notices and the wellness roster" },
  schedule: { key: "schedule", href: "/ops/schedule", label: "Schedule", area: "staff", hint: "Who works which shift" },
  coverage: { key: "coverage", href: "/ops/coverage", label: "Coverage", area: "staff", hint: "Call-outs, covers and time off" },
  team: { key: "team", href: "/ops/team", label: "Team", area: "admin", hint: "Staff list, shifts and dropdown choices" },
  activity: { key: "activity", href: "/ops/activity", label: "Activity", area: "admin", hint: "Who changed what, and every export" },
  admin: { key: "admin", href: "/ops/admin", label: "Admin panel", area: "admin", hint: "Documents, notices, tasks and accounts" },
  items: { key: "items", href: "/ops/items", label: "Service Item Tracker", area: "clients", hint: "Who got sleeping bags, jackets and other items" },
  resources: { key: "resources", href: "/ops/resources", label: "Resources", area: "clients", hint: "Where to refer a client for a need" },
  alerts: { key: "alerts", href: "/ops/alerts", label: "Alerts", area: "daily", hint: "What needs a Lead or Admin: supplies low or out" },
  impact: { key: "impact", href: "/ops/impact", label: "Impact", area: "daily", hint: "The team's work in numbers, for meetings and reports" },
  guide: { key: "guide", href: "/ops/guide", label: "Team Guide", area: "staff", hint: "Expectations, rules and what to keep in mind" },
};

/** The four tabs one tap away on a phone. Leads use the operations tabs (assumption). */
export function tabsFor(w: NavWho): NavKey[] {
  if (w.admin) return ["today", "tents", "map", "records"];
  if (w.position === "case_manager") return ["today", "tasks", "wellness", "map"];
  return ["today", "tasks", "map", "tents"];
}

/** Menu groups, filtered to what this person may open. */
export function groupsFor(w: NavWho): { title: string; items: NavKey[] }[] {
  const g: { title: string; items: NavKey[] }[] = [
    { title: "Daily", items: ["today", "tasks", "posts", ...(w.lead || w.admin ? ["handoff" as const, "alerts" as const] : []), "impact"] },
    { title: "Shelter", items: ["wellness", "tents", "map", ...(ROUNDS_ON ? ["rounds" as const] : []), "laundry", "towels", "supplies"] },
    { title: "Clients", items: ["items", "records", "resources", "forms"] },
    { title: "Staff", items: ["guide", "schedule", "coverage"] },
  ];
  if (w.admin) g.push({ title: "Admin", items: ["admin", "team", "activity"] });
  return g;
}

/** Quick add: the most common entries, from anywhere. */
export function quickAdd(w: NavWho): { href: string; label: string }[] {
  return [
    { href: "/ops/wellness", label: "Wellness check" },
    { href: "/ops/resources", label: "Find a resource" },
    { href: "/ops/tents/intake", label: "New intake" },
    { href: "/ops/records?k=service&new=1", label: "Log a service" },
    { href: "/ops/records?k=appointment&new=1", label: "CM appointment" },
    ...(ROUNDS_ON ? [{ href: "/ops/rounds", label: "Log a round" }] : []),
    { href: "/ops/items", label: "Give an item" },
    { href: "/ops/laundry", label: "Laundry drop-off" },
    { href: "/ops/towels", label: "Towel checkout" },
    { href: "/ops/supplies", label: "Count supplies" },
    ...(w.lead || w.admin ? [{ href: "/ops/tasks?new=1", label: "Add a task" }, { href: "/ops/handoff", label: "Write handoff" }] : []),
  ];
}

/** Which nav item a path belongs to (the Map lives under /ops/tents but is its own tab). */
export function activeKey(path: string): NavKey | null {
  if (path === "/ops") return "today";
  if (path.startsWith("/ops/tents/map")) return "map";
  const hit = Object.values(NAV).filter((i) => i.href !== "/ops" && path.startsWith(i.href)).sort((a, b) => b.href.length - a.href.length)[0];
  return hit?.key ?? null;
}

export const AREA_LABEL: Record<NavArea, string> = { daily: "Daily", shelter: "Shelter", clients: "Clients", staff: "Staff", admin: "Admin" };

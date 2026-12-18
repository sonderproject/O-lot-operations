// Navigation model (owner, 2026-12-17): the four phone tabs depend on the person's role,
// everything else sits in the Menu, grouped. One list drives the phone tab bar, the Menu
// sheet and the computer top bar, so they never disagree.

export type NavKey = "today" | "tasks" | "posts" | "handoff" | "wellness" | "tents" | "map" | "supplies" | "records" | "forms" | "schedule" | "coverage" | "team" | "activity" | "admin";
export type NavItem = { key: NavKey; href: string; label: string };
export type NavWho = { admin: boolean; lead: boolean; position: "shelter_staff" | "case_manager" | null };

export const NAV: Record<NavKey, NavItem> = {
  today: { key: "today", href: "/ops", label: "Today" },
  tasks: { key: "tasks", href: "/ops/tasks", label: "Tasks" },
  posts: { key: "posts", href: "/ops/posts", label: "Posts" },
  handoff: { key: "handoff", href: "/ops/handoff", label: "Handoff" },
  wellness: { key: "wellness", href: "/ops/wellness", label: "Wellness" },
  tents: { key: "tents", href: "/ops/tents", label: "Roster" },
  map: { key: "map", href: "/ops/tents/map", label: "Map" },
  supplies: { key: "supplies", href: "/ops/supplies", label: "Supplies" },
  records: { key: "records", href: "/ops/records", label: "Records" },
  forms: { key: "forms", href: "/ops/forms", label: "Forms" },
  schedule: { key: "schedule", href: "/ops/schedule", label: "Schedule" },
  coverage: { key: "coverage", href: "/ops/coverage", label: "Coverage" },
  team: { key: "team", href: "/ops/team", label: "Team" },
  activity: { key: "activity", href: "/ops/activity", label: "Activity" },
  admin: { key: "admin", href: "/ops/admin", label: "Admin panel" },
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
    { title: "Daily", items: ["today", "tasks", "posts", ...(w.lead || w.admin ? ["handoff" as const] : [])] },
    { title: "Shelter", items: ["wellness", "tents", "map", "supplies"] },
    { title: "Clients", items: ["records", "forms"] },
    { title: "Staff", items: ["schedule", "coverage"] },
  ];
  if (w.admin) g.push({ title: "Admin", items: ["admin", "team", "activity"] });
  return g;
}

/** Quick add: the most common entries, from anywhere. */
export function quickAdd(w: NavWho): { href: string; label: string }[] {
  return [
    { href: "/ops/wellness", label: "Wellness check" },
    { href: "/ops/tents/intake", label: "New intake" },
    { href: "/ops/records?k=service&new=1", label: "Log a service" },
    { href: "/ops/records?k=appointment&new=1", label: "CM appointment" },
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

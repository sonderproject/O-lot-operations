// Builds the shift handoff as plain text to paste into Microsoft Teams. No imports: unit-tested in plain node.
// Owner's call (2026-12-16): participant names are fine in the Teams copy.

/** The UTC instant of a shelter wall-clock time (America/Los_Angeles) on a day. */
export function shelterInstant(day: string, hhmm: string): Date {
  const [y, mo, d] = day.split("-").map(Number);
  const [h, m] = hhmm.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, m);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return new Date(guess + (guess - shown));
}

/** Start and end of a shift; one that ends before it starts (3rd) ends the next morning. */
export function shiftWindow(day: string, starts: string, ends: string): { from: Date; to: Date } {
  const from = shelterInstant(day, starts.slice(0, 5));
  let to = shelterInstant(day, ends.slice(0, 5));
  if (to <= from) { const n = new Date(`${day}T12:00:00Z`); n.setUTCDate(n.getUTCDate() + 1); to = shelterInstant(n.toISOString().slice(0, 10), ends.slice(0, 5)); }
  return { from, to };
}

/** Equipment checked at every handoff (owner, 2026-12-16). */
export const EQUIPMENT = [{ key: "radios", label: "Radios" }, { key: "keys", label: "Keys" }, { key: "phones", label: "Phones" }] as const;
export type Equipment = Partial<Record<(typeof EQUIPMENT)[number]["key"], boolean>>;

export type HandoffInput = {
  title: string; from: string;
  incidents: string; notices: string; equipment: Equipment; equipmentNote: string; notes: string; followUps: string;
  rosterChanges: string[];
  sites: { name: string; people: number; occupied: number; vacant: number; offline: number; am: number; pm: number }[];
  missed: { tent: string; name: string; streak: number }[];
  tasksDone: { title: string; by: string }[];
  tasksOpen: { title: string; who: string }[];
};

const list = (xs: string[]) => xs.map((x) => `- ${x}`).join("\n");

export function buildHandoffText(h: HandoffInput): string {
  const out: string[] = [`HANDOFF · ${h.title}`, `From: ${h.from}`];
  const sec = (head: string, body: string) => { if (body.trim()) out.push("", head, body.trim()); };
  sec("INCIDENTS / EVENTS", h.incidents || "None reported.");
  sec("IMPORTANT NOTICES & CHANGES", [h.notices.trim(), h.rosterChanges.length ? `Roster changes this shift:\n${list(h.rosterChanges)}` : ""].filter(Boolean).join("\n\n") || "None.");
  const eq = EQUIPMENT.map((e) => h.equipment[e.key] === true ? `✅ ${e.label}: all turned in` : h.equipment[e.key] === false ? `⚠️ ${e.label}: missing` : `${e.label}: not checked`);
  sec("EQUIPMENT CHECK", [...eq, h.equipmentNote ? `Note: ${h.equipmentNote}` : ""].filter(Boolean).join("\n"));
  const w = h.sites.filter((s) => s.people > 0).map((s) =>
    `${s.name}: ${s.people} people · ${s.occupied} occupied · ${s.vacant} vacant · ${s.offline} offline\n${s.name} checks: morning ${s.am} of ${s.people} · evening ${s.pm} of ${s.people}`);
  const m3 = h.missed.filter((m) => m.streak >= 3), m2 = h.missed.filter((m) => m.streak === 2);
  if (m3.length) w.push(`Missed 3+ checks in a row (needs follow-up):\n${list(m3.map((m) => `${m.tent} ${m.name} (${m.streak})`))}`);
  if (m2.length) w.push(`Missed 2 checks in a row:\n${list(m2.map((m) => `${m.tent} ${m.name}`))}`);
  sec("WELLNESS & TENTS", w.join("\n") || "No one housed.");
  const total = h.tasksDone.length + h.tasksOpen.length;
  sec(`TASKS (${h.tasksDone.length} of ${total} done)`, total === 0 ? "No tasks." : [
    h.tasksDone.length ? `Done:\n${list(h.tasksDone.map((t) => `✓ ${t.title} (${t.by})`))}` : "",
    h.tasksOpen.length ? `Not done (carry over):\n${list(h.tasksOpen.map((t) => `☐ ${t.title} · ${t.who}`))}` : "",
  ].filter(Boolean).join("\n"));
  sec("NOTES", h.notes);
  sec("FOLLOW-UPS FOR NEXT SHIFT", h.followUps);
  return out.join("\n");
}

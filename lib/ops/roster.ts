// Who works a shift: the weekly pattern, minus time off and call-outs, plus anyone covering.
export type Staff = { id: string; full_name: string; active: boolean; position?: string; home_shift?: number | null; profile_id?: string | null; removed_at?: string | null };
export type Pattern = { staff_id: string; weekday: number; shift: number };
export type CoverageEvent = {
  id: string; day: string; shift: number; staff_id: string; kind: string;
  starts: string | null; ends: string | null; note: string;
};

export const KIND_LABEL: Record<string, string> = {
  call_out: "Called out", pto: "PTO", ncns: "No call no show", sick: "Sick",
  bereavement: "Bereavement", sent_home: "Sent home", cover: "Covering", other: "Other",
};
export const KINDS = Object.keys(KIND_LABEL);
export const isAbsence = (kind: string) => kind !== "cover";

export type RosterEntry = { staff: Staff; cover?: CoverageEvent };
export type Roster = { working: RosterEntry[]; away: { staff: Staff; event: CoverageEvent }[] };

export function rosterFor(
  day: string, weekday: number, shift: number,
  staff: Staff[], patterns: Pattern[], events: CoverageEvent[],
): Roster {
  const byId = new Map(staff.map((s) => [s.id, s]));
  const todays = events.filter((e) => e.day === day && e.shift === shift);
  const away = new Map<string, CoverageEvent>();
  const covers = new Map<string, CoverageEvent>();
  for (const e of todays) (isAbsence(e.kind) ? away : covers).set(e.staff_id, e);

  const working: RosterEntry[] = [];
  const seen = new Set<string>();
  for (const p of patterns) {
    if (p.weekday !== weekday || p.shift !== shift) continue;
    const s = byId.get(p.staff_id);
    if (!s || !s.active || away.has(s.id) || seen.has(s.id)) continue;
    seen.add(s.id);
    working.push({ staff: s, cover: covers.get(s.id) });
  }
  for (const [id, e] of covers) {
    const s = byId.get(id);
    if (s && !seen.has(id) && !away.has(id)) { seen.add(id); working.push({ staff: s, cover: e }); }
  }
  working.sort((a, b) => a.staff.full_name.localeCompare(b.staff.full_name));
  const awayList = [...away].flatMap(([id, event]) => { const s = byId.get(id); return s ? [{ staff: s, event }] : []; })
    .sort((a, b) => a.staff.full_name.localeCompare(b.staff.full_name));
  return { working, away: awayList };
}

/** Calendar colour for one shift: red = short-staffed, green = coverage arranged, amber = someone out but still covered. */
export function shiftStatus(r: Roster, minStaff: number): "gap" | "covered" | "out" | "normal" {
  if (r.working.length < minStaff) return "gap";
  if (r.working.some((w) => w.cover)) return "covered";
  if (r.away.length) return "out";
  return "normal";
}

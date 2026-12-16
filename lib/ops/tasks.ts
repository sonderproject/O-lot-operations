// No imports: this file is also loaded by the plain-node unit tests.
const isoWeekday = (day: string) => { const d = new Date(`${day}T12:00:00Z`).getUTCDay(); return d === 0 ? 7 : d; };

export type Task = {
  id: string; title: string; details: string; site_code: string | null;
  assign_kind: "person" | "shift" | "everyone"; staff_ids: string[]; shift: number | null;
  repeat: "none" | "daily" | "weekly"; weekdays: number[]; starts_on: string; ends_on: string | null; active: boolean;
  at?: string | null;
};
export const REPEAT_LABEL = { none: "One time", daily: "Every day", weekly: "Weekly" } as const;
export const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Does the task show on the board for this day? */
export function occursOn(t: Pick<Task, "active" | "repeat" | "weekdays" | "starts_on" | "ends_on">, day: string): boolean {
  if (!t.active || day < t.starts_on || (t.ends_on && day > t.ends_on)) return false;
  if (t.repeat === "none") return day === t.starts_on;
  if (t.repeat === "weekly") return t.weekdays.includes(isoWeekday(day));
  return true;
}

/** Is this task mine today: assigned to me, or to a shift I'm working? */
export function isMine(t: Pick<Task, "assign_kind" | "staff_ids" | "shift">, myStaffId: string | null, myShifts: number[]): boolean {
  if (t.assign_kind === "person") return !!myStaffId && (t.staff_ids ?? []).includes(myStaffId);
  if (t.assign_kind === "shift") return t.shift != null && myShifts.includes(t.shift);
  return false;
}

/** "Gio, Jordan, Julie" for a person task; the shift or "Everyone" otherwise. */
export function assigneeLabel(t: Pick<Task, "assign_kind" | "staff_ids" | "shift">, staffName: Map<string, string>, shiftLabel: Record<number, string>): string {
  if (t.assign_kind === "person") return (t.staff_ids ?? []).map((id) => staffName.get(id) ?? "Someone").join(", ") || "Someone";
  if (t.assign_kind === "shift") return shiftLabel[t.shift ?? 0] ?? "Shift";
  return "Everyone";
}

/** Minutes into the shift's day; 3rd shift's early-morning times sort after its late-evening ones. */
function clockKey(t: Pick<Task, "shift" | "at">): number {
  if (!t.at) return 9999;
  const [h, m] = t.at.split(":").map(Number);
  const mins = h * 60 + m;
  return t.shift === 3 && mins < 12 * 60 ? mins + 1440 : mins;
}

/** Board order: shift 1, 2, 3, then any time; by time within a shift (untimed last), then title. */
export function byShift(a: Pick<Task, "shift" | "title" | "at">, b: Pick<Task, "shift" | "title" | "at">): number {
  return (a.shift ?? 9) - (b.shift ?? 9) || clockKey(a) - clockKey(b) || a.title.localeCompare(b.title);
}

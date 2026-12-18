// No imports: this file is also loaded by the plain-node unit tests.
const isoWeekday = (day: string) => { const d = new Date(`${day}T12:00:00Z`).getUTCDay(); return d === 0 ? 7 : d; };

export type Task = {
  id: string; title: string; details: string; site_code: string | null;
  assign_kind: "person" | "shift" | "everyone"; staff_ids: string[]; shift: number | null;
  repeat: "none" | "daily" | "weekly"; weekdays: number[]; starts_on: string; ends_on: string | null; active: boolean;
  at?: string | null; auto_complete?: boolean;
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

// Timing (owner, 2026-12-17). A task is due at its time; untimed, at the end of its shift; with no shift,
// at the end of the day. Minutes count from midnight of the task's day (3rd shift runs past 1440).
export const SHIFT_END_MIN: Record<number, number> = { 1: 15 * 60, 2: 23 * 60, 3: 24 * 60 + 7 * 60 };
export const WINDOW_MIN = 120; // Today shows what's due in the next 2 hours, plus anything late

export function dueMin(t: Pick<Task, "shift" | "at">): number {
  if (t.at) return clockKey(t);
  return t.shift ? SHIFT_END_MIN[t.shift] ?? 1440 : 1440;
}

/** The shelter clock as minutes from midnight of `day` (negative before it, past 1440 after it). */
export function minutesInto(day: string, clock: { day: string; minutes: number }): number {
  const days = Math.round((Date.parse(`${clock.day}T12:00:00Z`) - Date.parse(`${day}T12:00:00Z`)) / 86_400_000);
  return days * 1440 + clock.minutes;
}

/** Auto-complete tasks (Admin picks; daily ones by default) count as done once their time has passed. */
export function autoDone(t: Pick<Task, "shift" | "at" | "auto_complete">, day: string, clock: { day: string; minutes: number }): boolean {
  return !!t.auto_complete && dueMin(t) <= minutesInto(day, clock);
}

export type TaskState = "done" | "auto" | "skipped" | "late" | "now" | "soon";
/** done / auto (green), late or due within 2 hours (orange), coming up later (teal), skipped today. */
export function taskState(t: Pick<Task, "shift" | "at" | "auto_complete">, day: string, clock: { day: string; minutes: number }, done: boolean, skipped = false): TaskState {
  if (done) return "done";
  if (skipped) return "skipped";
  if (autoDone(t, day, clock)) return "auto";
  const left = dueMin(t) - minutesInto(day, clock);
  return left < 0 ? "late" : left <= WINDOW_MIN ? "now" : "soon";
}

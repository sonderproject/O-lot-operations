// Shelter clock. All shift math uses the shelter's own time zone, never the server's.
export const TZ = "America/Los_Angeles";

export type ShiftNo = 1 | 2 | 3;

/** Date (YYYY-MM-DD) and minutes since midnight at the shelter. */
export function shelterNow(at: Date = new Date()): { day: string; minutes: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(at).map((p) => [p.type, p.value]),
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 1 = Monday ... 7 = Sunday. */
export function isoWeekday(day: string): number {
  const w = new Date(`${day}T12:00:00Z`).getUTCDay();
  return w === 0 ? 7 : w;
}

export function mondayOf(day: string): string {
  return addDays(day, 1 - isoWeekday(day));
}

export function isDay(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`));
}

/**
 * The shift running now. Shifts overlap by 30 minutes; the one that started last wins.
 * 3rd shift belongs to the day it starts (10:30 PM), like the post tracker.
 */
export function currentShift(day: string, minutes: number): { day: string; shift: ShiftNo } {
  if (minutes >= 22 * 60 + 30) return { day, shift: 3 };
  if (minutes < 6 * 60 + 30) return { day: addDays(day, -1), shift: 3 };
  if (minutes >= 14 * 60 + 30) return { day, shift: 2 };
  return { day, shift: 1 };
}

export function prevShift(day: string, shift: ShiftNo): { day: string; shift: ShiftNo } {
  return shift === 1 ? { day: addDays(day, -1), shift: 3 } : { day, shift: (shift - 1) as ShiftNo };
}

export function nextShift(day: string, shift: ShiftNo): { day: string; shift: ShiftNo } {
  return shift === 3 ? { day: addDays(day, 1), shift: 1 } : { day, shift: (shift + 1) as ShiftNo };
}

export function shiftNo(v: unknown): ShiftNo | null {
  const n = Number(v);
  return n === 1 || n === 2 || n === 3 ? n : null;
}

export const SHIFT_LABEL: Record<ShiftNo, string> = { 1: "1st shift", 2: "2nd shift", 3: "3rd shift" };

export function dayLabel(day: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
}

/** "14:30:00" -> "2:30 PM" */
export function timeLabel(t: string | null | undefined): string {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, "0")} ${ampm}` : `${h12} ${ampm}`;
}

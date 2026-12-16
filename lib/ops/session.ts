// Sign-in lifetime on shared work phones: lock after 30 idle minutes, end after one shift.
export const IDLE_MINUTES = 30;
export const MAX_HOURS = 9;
export const START_COOKIE = "ol_start";
export const SEEN_COOKIE = "ol_seen";

export function sessionVerdict(now: number, start: number, seen: number): "ok" | "idle" | "shift" {
  if (start && now - start > MAX_HOURS * 3600_000) return "shift";
  if (seen && now - seen > IDLE_MINUTES * 60_000) return "idle";
  return "ok";
}

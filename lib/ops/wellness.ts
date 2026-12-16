// Wellness checks and the missed bed check counter (Shelter Coordinator reset rules):
// two misses in a row are flagged (the old Site 2 whiteboard), three go to a lead or the
// program manager. A "Locked" check couldn't confirm either way, so it neither counts nor resets.

export type Round = "am" | "pm";
export type CheckStatus = "present" | "not_present" | "locked";
export type Check = { participant_id: string; day: string; round: Round; status: CheckStatus; checked_at: string };

export const ROUNDS: Round[] = ["am", "pm"];
export const ROUND_LABEL: Record<Round, string> = { am: "Morning check (10–11 am)", pm: "Evening check (6:30 pm)" };
export const ROUND_SHORT: Record<Round, string> = { am: "Morning", pm: "Evening" };
export const STATUS_LABEL: Record<CheckStatus, string> = { present: "Here", not_present: "Not here", locked: "Locked" };
export const FLAG_AT = 2;
export const ESCALATE_AT = 3;

/** The round staff are most likely doing now: morning until 2 pm, evening after. */
export function currentRound(minutes: number): Round {
  return minutes < 14 * 60 ? "am" : "pm";
}

export function isRound(v: unknown): v is Round {
  return v === "am" || v === "pm";
}

const order = (c: Pick<Check, "day" | "round">) => `${c.day}${c.round === "pm" ? "2" : "1"}`;

/** Misses in a row, newest first, ignoring Locked; stops at the last time they were there. */
export function missedStreak(checks: Check[]): { streak: number; lastMissedAt: string | null } {
  const sorted = [...checks].sort((a, b) => order(b).localeCompare(order(a)));
  let streak = 0;
  let lastMissedAt: string | null = null;
  for (const c of sorted) {
    if (c.status === "present") break;
    if (c.status === "not_present") {
      streak++;
      lastMissedAt ??= c.checked_at;
    }
  }
  return { streak, lastMissedAt };
}

/** Streaks for every participant at once. */
export function streaksFor(checks: Check[]): Map<string, { streak: number; lastMissedAt: string | null }> {
  const by = new Map<string, Check[]>();
  for (const c of checks) by.set(c.participant_id, [...(by.get(c.participant_id) ?? []), c]);
  return new Map([...by].map(([id, list]) => [id, missedStreak(list)]));
}

/** Needs a lead: 3+ misses and not reviewed since the latest miss. */
export function needsEscalation(s: { streak: number; lastMissedAt: string | null }, reviewedAt: string | null): boolean {
  return s.streak >= ESCALATE_AT && (!reviewedAt || !s.lastMissedAt || reviewedAt < s.lastMissedAt);
}

/** A1, A2, ... A10, B1 (and V-A1 ...): row letters first, then the number. */
export function tentKey(code: string): [string, number] {
  const m = code.toUpperCase().match(/^(.*?)(\d+)$/);
  return m ? [m[1], Number(m[2])] : [code.toUpperCase(), 0];
}
export function byTent(a: string, b: string): number {
  const [ra, na] = tentKey(a), [rb, nb] = tentKey(b);
  return ra === rb ? na - nb : ra.localeCompare(rb);
}
/** "A" for A12, "V-B" for V-B3. */
export const tentRow = (code: string) => tentKey(code)[0];

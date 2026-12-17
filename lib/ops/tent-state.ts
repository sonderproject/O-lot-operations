// No imports: this file is also loaded by the plain-node unit tests.
// One place that decides what a tent "is" right now, so Today, Tents, the map and intake all agree.

export type TentLike = { status: "open" | "offline"; needs_cleanout?: boolean; needs_replacement?: boolean };
export type TentState = "occupied" | "ready" | "flagged" | "offline";

/** occupied: someone lives there. ready: open, empty, no flags (can take an intake). flagged: empty, needs clean-out or replacement. offline: not usable. */
export function tentState(t: TentLike, people: number): TentState {
  if (people > 0) return "occupied";
  if (t.needs_cleanout || t.needs_replacement) return "flagged";
  if (t.status === "offline") return "offline";
  return "ready";
}

export const isReady = (t: TentLike, people: number) => tentState(t, people) === "ready";

export type TentCounts = { total: number; ready: number; occupied: number; offline: number; cleanout: number; replacement: number; people: number };

/** Counts for one site. Clean-out and replacement count every flagged tent, occupied or not. */
export function tentCounts(tents: TentLike[], peopleIn: (i: number) => number): TentCounts {
  const c: TentCounts = { total: tents.length, ready: 0, occupied: 0, offline: 0, cleanout: 0, replacement: 0, people: 0 };
  tents.forEach((t, i) => {
    const n = peopleIn(i);
    c.people += n;
    const s = tentState(t, n);
    if (s === "ready") c.ready++;
    else if (s === "occupied") c.occupied++;
    else if (s === "offline" || (s === "flagged" && t.status === "offline")) c.offline++;
    if (t.needs_cleanout) c.cleanout++;
    if (t.needs_replacement) c.replacement++;
  });
  return c;
}

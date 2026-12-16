import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, currentShift, isoWeekday, mondayOf, nextShift, prevShift, shelterNow, timeLabel } from "../lib/ops/time.ts";
import { rosterFor, shiftStatus, type CoverageEvent, type Pattern, type Staff } from "../lib/ops/roster.ts";
import { sessionVerdict } from "../lib/ops/session.ts";

test("shelter clock uses Pacific time", () => {
  // 2026-12-16 06:00 UTC is 22:00 on Dec 15 in Los Angeles.
  assert.deepEqual(shelterNow(new Date("2026-12-16T06:00:00Z")), { day: "2026-12-15", minutes: 22 * 60 });
});

test("current shift picks the one that started last", () => {
  assert.deepEqual(currentShift("2026-12-16", 6 * 60 + 29), { day: "2026-12-15", shift: 3 });
  assert.deepEqual(currentShift("2026-12-16", 6 * 60 + 30), { day: "2026-12-16", shift: 1 });
  assert.deepEqual(currentShift("2026-12-16", 14 * 60 + 30), { day: "2026-12-16", shift: 2 });
  assert.deepEqual(currentShift("2026-12-16", 22 * 60 + 30), { day: "2026-12-16", shift: 3 });
});

test("dates", () => {
  assert.equal(isoWeekday("2026-12-14"), 1);
  assert.equal(isoWeekday("2026-12-20"), 7);
  assert.equal(mondayOf("2026-12-20"), "2026-12-14");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.deepEqual(prevShift("2026-12-16", 1), { day: "2026-12-15", shift: 3 });
  assert.deepEqual(nextShift("2026-12-16", 3), { day: "2026-12-17", shift: 1 });
  assert.equal(timeLabel("14:30:00"), "2:30 PM");
  assert.equal(timeLabel("00:00"), "12 AM");
});

const staff: Staff[] = [
  { id: "f", full_name: "Fred", active: true }, { id: "e", full_name: "Enrique", active: true },
  { id: "c", full_name: "Cliff", active: true }, { id: "x", full_name: "Gone", active: false },
];
const patterns: Pattern[] = [
  { staff_id: "f", weekday: 3, shift: 3 }, { staff_id: "e", weekday: 3, shift: 3 }, { staff_id: "x", weekday: 3, shift: 3 },
];
const ev = (staff_id: string, kind: string, starts: string | null = null): CoverageEvent =>
  ({ id: staff_id + kind, day: "2026-12-16", shift: 3, staff_id, kind, starts, ends: null, note: "" });

test("roster: pattern minus call-outs plus covers, inactive staff left out", () => {
  const r = rosterFor("2026-12-16", 3, 3, staff, patterns, [ev("f", "call_out"), ev("c", "cover", "23:00")]);
  assert.deepEqual(r.working.map((w) => w.staff.full_name), ["Cliff", "Enrique"]);
  assert.deepEqual(r.away.map((a) => a.staff.full_name), ["Fred"]);
  assert.equal(shiftStatus(r, 2), "covered");
  assert.equal(shiftStatus(r, 3), "gap");
});

test("roster: events on other days don't count", () => {
  const r = rosterFor("2026-12-16", 3, 3, staff, patterns, [{ ...ev("f", "pto"), day: "2026-12-17" }]);
  assert.equal(r.working.length, 2);
  assert.equal(shiftStatus(r, 2), "normal");
  assert.equal(shiftStatus(rosterFor("2026-12-16", 3, 3, staff, patterns, [ev("f", "pto")]), 1), "out");
});

test("session: idle lock and one-shift cap", () => {
  const t = Date.parse("2026-12-16T12:00:00Z");
  assert.equal(sessionVerdict(t, t - 3600e3, t - 60e3), "ok");
  assert.equal(sessionVerdict(t, t - 3600e3, t - 31 * 60e3), "idle");
  assert.equal(sessionVerdict(t, t - 9.5 * 3600e3, t - 60e3), "shift");
  assert.equal(sessionVerdict(t, 0, 0), "ok");
});

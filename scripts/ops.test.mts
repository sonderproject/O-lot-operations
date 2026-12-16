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

import { byTent, currentRound, missedStreak, needsEscalation, type Check } from "../lib/ops/wellness.ts";
const ck = (day: string, round: "am" | "pm", status: Check["status"]): Check => ({ participant_id: "p", day, round, status, checked_at: `${day}T${round === "am" ? "18" : "02"}:00:00Z` });

test("missed bed checks count in a row, Locked is skipped, Here resets", () => {
  assert.equal(missedStreak([]).streak, 0);
  assert.equal(missedStreak([ck("2026-12-14", "pm", "present"), ck("2026-12-15", "am", "not_present"), ck("2026-12-15", "pm", "not_present")]).streak, 2);
  assert.equal(missedStreak([ck("2026-12-15", "am", "not_present"), ck("2026-12-15", "pm", "locked"), ck("2026-12-16", "am", "not_present"), ck("2026-12-14", "pm", "not_present")]).streak, 3);
  assert.equal(missedStreak([ck("2026-12-15", "am", "not_present"), ck("2026-12-16", "am", "present")]).streak, 0);
});

test("escalation clears once reviewed after the latest miss", () => {
  const s = { streak: 3, lastMissedAt: "2026-12-16T02:00:00Z" };
  assert.equal(needsEscalation(s, null), true);
  assert.equal(needsEscalation(s, "2026-12-16T03:00:00Z"), false);
  assert.equal(needsEscalation(s, "2026-12-15T03:00:00Z"), true);
  assert.equal(needsEscalation({ streak: 2, lastMissedAt: s.lastMissedAt }, null), false);
});

test("tents sort by row then number; rounds switch at 2 pm", () => {
  assert.deepEqual(["B1", "A10", "A2", "V-A1", "A1"].sort(byTent), ["A1", "A2", "A10", "B1", "V-A1"]);
  assert.equal(currentRound(13 * 60 + 59), "am");
  assert.equal(currentRound(14 * 60), "pm");
});

import { occursOn, isMine, byShift } from "../lib/ops/tasks.ts";
test("tasks: one-off, daily, weekly and end dates", () => {
  const base = { active: true, weekdays: [] as number[], starts_on: "2026-12-16", ends_on: null as string | null };
  assert.equal(occursOn({ ...base, repeat: "none" }, "2026-12-16"), true);
  assert.equal(occursOn({ ...base, repeat: "none" }, "2026-12-17"), false);
  assert.equal(occursOn({ ...base, repeat: "daily" }, "2026-12-15"), false);
  assert.equal(occursOn({ ...base, repeat: "daily" }, "2027-01-03"), true);
  assert.equal(occursOn({ ...base, repeat: "daily", ends_on: "2026-12-20" }, "2026-12-21"), false);
  // 2026-12-16 is a Wednesday (3), 2026-12-21 a Monday (1)
  assert.equal(occursOn({ ...base, repeat: "weekly", weekdays: [1] }, "2026-12-21"), true);
  assert.equal(occursOn({ ...base, repeat: "weekly", weekdays: [1] }, "2026-12-22"), false);
  assert.equal(occursOn({ ...base, repeat: "daily", active: false }, "2026-12-16"), false);
});
test("tasks: mine and order", () => {
  assert.equal(isMine({ assign_kind: "person", staff_id: "a", shift: null }, "a", []), true);
  assert.equal(isMine({ assign_kind: "person", staff_id: "a", shift: null }, "b", [1]), false);
  assert.equal(isMine({ assign_kind: "shift", staff_id: null, shift: 2 }, "b", [2]), true);
  assert.equal(isMine({ assign_kind: "everyone", staff_id: null, shift: null }, "b", [1, 2, 3]), false);
  const s = [{ shift: null, title: "b" }, { shift: 2, title: "a" }, { shift: 1, title: "z" }].sort(byShift);
  assert.deepEqual(s.map((x) => x.title), ["z", "a", "b"]);
});

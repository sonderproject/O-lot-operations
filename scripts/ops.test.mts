import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, currentShift, isoWeekday, mondayOf, nextShift, prevShift, shelterNow, timeLabel } from "../lib/ops/time.ts";
import { rosterFor, shiftStatus, type CoverageEvent, type Pattern, type Staff } from "../lib/ops/roster.ts";
import { sessionVerdict } from "../lib/ops/session.ts";
import { isReady, tentCounts, tentState } from "../lib/ops/tent-state.ts";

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
  assert.equal(isMine({ assign_kind: "person", staff_ids: ["c", "a"], shift: null }, "a", []), true);
  assert.equal(isMine({ assign_kind: "person", staff_ids: ["a"], shift: null }, "b", [1]), false);
  assert.equal(isMine({ assign_kind: "shift", staff_ids: [], shift: 2 }, "b", [2]), true);
  assert.equal(isMine({ assign_kind: "everyone", staff_ids: [], shift: null }, "b", [1, 2, 3]), false);
  const s = [{ shift: null, title: "b" }, { shift: 2, title: "a" }, { shift: 1, title: "z" }].sort(byShift);
  assert.deepEqual(s.map((x) => x.title), ["z", "a", "b"]);
  const t = [{ shift: 1, title: "untimed", at: null }, { shift: 1, title: "noon", at: "12:00:00" }, { shift: 1, title: "nine", at: "09:00:00" },
    { shift: 3, title: "dawn", at: "05:30:00" }, { shift: 3, title: "late", at: "23:00:00" }].sort(byShift);
  assert.deepEqual(t.map((x) => x.title), ["nine", "noon", "untimed", "late", "dawn"]);
});

import { buildHandoffText, shiftWindow } from "../lib/ops/handoff.ts";
test("handoff: shift windows in shelter time, 3rd shift crosses midnight", () => {
  const w2 = shiftWindow("2026-12-16", "14:30:00", "23:00:00"); // PST = UTC-8
  assert.equal(w2.from.toISOString(), "2026-12-16T22:30:00.000Z");
  assert.equal(w2.to.toISOString(), "2026-12-17T07:00:00.000Z");
  const w3 = shiftWindow("2026-12-16", "22:30", "07:00");
  assert.equal(w3.to.toISOString(), "2026-12-17T15:00:00.000Z");
  const summer = shiftWindow("2026-07-01", "06:30", "15:00"); // PDT = UTC-7
  assert.equal(summer.from.toISOString(), "2026-07-01T13:30:00.000Z");
});
test("handoff: text sections", () => {
  const t = buildHandoffText({
    title: "Wed, Dec 16 · 2nd shift", from: "Sam", incidents: "", notices: "Water truck at 4pm", equipment: { radios: false, keys: true }, equipmentNote: "Radio 3 with night lead",
    notes: "", followUps: "Call maintenance", rosterChanges: ["Moved in: A4 Test Person"],
    sites: [{ name: "Site 2", people: 10, occupied: 9, vacant: 1, offline: 2, am: 10, pm: 4 }, { name: "Site V", people: 0, occupied: 0, vacant: 0, offline: 47, am: 0, pm: 0 }],
    missed: [{ tent: "C4", name: "A B", streak: 3 }, { tent: "F1", name: "C D", streak: 2 }],
    tasksDone: [{ title: "Restock", by: "Sam" }], tasksOpen: [{ title: "Sweep", who: "2nd shift" }],
  });
  assert.match(t, /^HANDOFF · Wed, Dec 16 · 2nd shift\nFrom: Sam/);
  assert.match(t, /INCIDENTS \/ EVENTS\nNone reported\./);
  assert.match(t, /Water truck at 4pm\n\nRoster changes this shift:\n- Moved in: A4 Test Person/);
  assert.match(t, /EQUIPMENT CHECK\n⚠️ Radios: missing\n✅ Keys: all turned in\nPhones: not checked\nNote: Radio 3 with night lead/);
  assert.match(t, /Site 2 checks: morning 10 of 10 · evening 4 of 10/);
  assert.doesNotMatch(t, /Site V/);
  assert.match(t, /needs follow-up\):\n- C4 A B \(3\)/);
  assert.match(t, /TASKS \(1 of 2 done\)/);
  assert.match(t, /☐ Sweep · 2nd shift/);
  assert.doesNotMatch(t, /\nNOTES\n/);
  assert.match(t, /FOLLOW-UPS FOR NEXT SHIFT\nCall maintenance$/);
});

import { clarityNote, readRecordForm, exportRows, usDate } from "../lib/ops/records.ts";

test("Clarity note: service in the Post Reference Matrix style", () => {
  const n = clarityNote({ id: "x", kind: "service", participant_id: null, client_name: "Pat Doe", uid: "AB12CD34E", tent: "C4", day: "2026-12-16",
    status: "Provided", fields: { category: "Basic Needs / Hygiene / Food", item: "Issued 1 razor, toothbrush", contact: "In-Person" }, note: "" });
  assert.equal(n, "12/16/2026 · Basic Needs / Hygiene / Food\nIssued 1 razor, toothbrush for Pat Doe (Clarity UID AB12CD34E), bed C4 (in-person).\nStatus: Provided.");
});

test("Clarity note: exit and suspension", () => {
  assert.match(clarityNote({ id: "x", kind: "exit", participant_id: null, client_name: "Pat Doe", uid: "", tent: "V-A2", day: "2026-12-01", status: "", fields: { reason: "Housing PSH" }, note: "" }),
    /^12\/1\/2026 · Program exit\nPat Doe, bed V-A2 exited: Housing PSH\.$/);
  assert.match(clarityNote({ id: "x", kind: "suspension", participant_id: null, client_name: "Pat Doe", uid: "1", tent: "", day: "2026-11-01", status: "Active", fields: { end_on: "2026-12-01" }, note: "" }),
    /suspended from 11\/1\/2026 to 12\/1\/2026\.\nStatus: Active\.$/);
});

test("Record form keeps only known fields and valid values", () => {
  const fd: Record<string, string> = { day: "2026-12-16", status: "Bogus", f_category: "Not a category", f_item: "Bus pass", f_follow_up: "12/20", f_secret: "x", note: " hi " };
  const r = readRecordForm("service", (k) => fd[k] ?? "");
  assert.deepEqual(r, { day: "2026-12-16", status: "", fields: { item: "Bus pass" }, note: "hi" });
  assert.equal(usDate("2026-03-05"), "3/5/2026");
  const e = exportRows("income", [{ id: "1", kind: "income", participant_id: null, client_name: "A", uid: "U", tent: "A1", day: null, status: "No income", fields: { monthly: "290" }, note: "" }]);
  assert.equal(e.headers[4], "Action category");
  assert.equal(e.body[0][6], "$290");
});

import { assigneeLabel } from "../lib/ops/tasks.ts";
test("assignee label lists every person on a task", () => {
  const names = new Map([["a", "Gio"], ["b", "Jordan"]]);
  assert.equal(assigneeLabel({ assign_kind: "person", staff_ids: ["a", "b"], shift: 1 }, names, { 1: "1st shift" }), "Gio, Jordan");
  assert.equal(assigneeLabel({ assign_kind: "shift", staff_ids: [], shift: 1 }, names, { 1: "1st shift" }), "1st shift");
  assert.equal(assigneeLabel({ assign_kind: "everyone", staff_ids: [], shift: null }, names, {}), "Everyone");
});

test("tent state: people win, then flags, then offline, else ready", () => {
  assert.equal(tentState({ status: "open", needs_cleanout: true }, 1), "occupied");
  assert.equal(tentState({ status: "offline", needs_cleanout: true }, 0), "flagged");
  assert.equal(tentState({ status: "open", needs_replacement: true }, 0), "flagged");
  assert.equal(tentState({ status: "offline" }, 0), "offline");
  assert.equal(isReady({ status: "open" }, 0), true);
  assert.equal(isReady({ status: "open", needs_cleanout: true }, 0), false);
});

test("tent counts add up per site", () => {
  const tents = [
    { status: "open" as const }, { status: "open" as const }, { status: "open" as const, needs_replacement: true },
    { status: "offline" as const, needs_cleanout: true }, { status: "offline" as const },
  ];
  const people = [1, 0, 2, 0, 0];
  assert.deepEqual(tentCounts(tents, (i) => people[i]), { total: 5, ready: 1, occupied: 2, offline: 2, cleanout: 1, replacement: 1, people: 3 });
});

import { sheetLayout, toSheetRow, fromSheetRow, rowKey } from "../lib/ops/excel-map.ts";

test("Excel sync: a tracker row goes to the sheet and comes back the same", () => {
  const r = { id: "11111111-2222-3333-4444-555555555555", kind: "appointment" as const, participant_id: null, client_name: "Pat Doe", uid: "AB12CD34E", tent: "C4", day: "2026-12-16",
    status: "", fields: { group: "DMV", referred_by: "Gio", referred_on: "2026-12-09", time: "14:30" }, note: "Bring ID", updated_at: "2026-12-17T10:00:00Z" };
  const { headers } = sheetLayout("appointment");
  const row = toSheetRow("appointment", r);
  assert.equal(headers.length, row.length);
  assert.ok(!headers.includes("App ID") && !headers.includes("Last changed"), "no helper columns in the sheet");
  assert.equal(rowKey("appointment", headers, row), rowKey("appointment", [...headers].reverse(), [...row].reverse()));
  const back = fromSheetRow("appointment", headers, row, "2026-12-17T10:00:00Z", r.id);
  assert.equal(back.app_id, r.id);
  assert.equal(back.day, "2026-12-16");
  assert.equal(back.modified_at, "2026-12-17T10:00:00Z");
  for (const [k, v] of Object.entries(r.fields)) if (back.fields[k] !== undefined) assert.equal(back.fields[k], v);
  assert.equal(back.fields.group, "DMV");
  assert.equal(back.note, "Bring ID");
});

test("Excel sync: a new sheet row (no App ID), columns in any order", () => {
  const back = fromSheetRow("service", ["Notes", "Client", "Date", "Tent"], ["Gave socks", "Sam Roe", "12/3/2026", "b2"]);
  assert.equal(back.app_id, null);
  assert.equal(back.day, "2026-12-03");
  assert.equal(back.tent, "B2");
  assert.equal(back.client_name, "Sam Roe");
});

import { autoDone, dueMin, minutesInto, taskState } from "../lib/ops/tasks.ts";
test("task timing: due time, shift end, auto-complete, 2-hour window", () => {
  const day = "2026-12-17";
  assert.equal(dueMin({ shift: 1, at: "10:00:00" }), 600);
  assert.equal(dueMin({ shift: 3, at: "01:30:00" }), 1440 + 90); // 3rd shift past midnight
  assert.equal(dueMin({ shift: 2, at: null }), 23 * 60);          // untimed: end of its shift
  assert.equal(dueMin({ shift: 3, at: null }), 1440 + 420);
  assert.equal(dueMin({ shift: null, at: null }), 1440);          // no shift: end of day
  assert.equal(minutesInto(day, { day: "2026-12-18", minutes: 60 }), 1500);
  const t = { shift: 1, at: "10:00:00", auto_complete: true };
  assert.equal(autoDone(t, day, { day, minutes: 599 }), false);
  assert.equal(autoDone(t, day, { day, minutes: 600 }), true);
  assert.equal(autoDone({ ...t, auto_complete: false }, day, { day, minutes: 900 }), false);
  assert.equal(autoDone(t, "2026-12-16", { day, minutes: 0 }), true); // yesterday's
  const m = { ...t, auto_complete: false };
  assert.equal(taskState(m, day, { day, minutes: 400 }, false), "soon");
  assert.equal(taskState(m, day, { day, minutes: 480 }, false), "now");
  assert.equal(taskState(m, day, { day, minutes: 601 }, false), "late");
  assert.equal(taskState(m, day, { day, minutes: 601 }, true), "done");
  assert.equal(taskState(t, day, { day, minutes: 601 }, false), "auto");
  assert.equal(taskState(m, day, { day, minutes: 601 }, false, true), "skipped");
});

import { cleanFields, pdfSafe, typedBoxes } from "../lib/ops/notices.ts";
test("notice fill-in spots: cleaned, typed boxes, safe text", () => {
  const f = cleanFields([{ k: "name", page: 0, x: 100.123, y: 700, size: 11 }, { k: "bad", page: 0, x: 1, y: 1, size: 10 }, { k: "text", label: " Items ", page: 1, x: 5, y: 5, size: 40, w: 300 }, { k: "reason", page: 0, x: "1", y: 2, size: 10 }]);
  assert.equal(f.length, 2);
  assert.deepEqual(f[0], { k: "name", page: 0, x: 100.1, y: 700, size: 11 });
  assert.equal(f[1].size, 24); assert.equal(f[1].label, "Items");
  assert.deepEqual(typedBoxes([...f, { k: "reason", page: 0, x: 1, y: 1, size: 10 }, { k: "reason", page: 1, x: 1, y: 1, size: 10 }]).map((b) => b.key), ["text:Items", "reason"]);
  assert.equal(pdfSafe("José’s “tent” – 🙂"), "José's \"tent\" - ");
});

import { periodRange, groups, headline } from "../lib/ops/impact.ts";
test("impact: periods and lines with nothing are left out", () => {
  assert.deepEqual(periodRange("2026-12-18", "month"), { key: "month", from: "2026-12-01", to: "2026-12-18", label: "December 2026" });
  assert.equal(periodRange("2026-01-05", "lastmonth").from, "2025-12-01");
  assert.equal(periodRange("2026-01-05", "lastmonth").to, "2025-12-31");
  assert.equal(periodRange("2026-12-18", "week").from, "2026-12-12");
  assert.equal(periodRange("2026-12-18", "custom", "2026-12-20", "2026-12-25").key, "month"); // future dates refused
  assert.equal(periodRange("2026-12-18", "custom", "2026-11-01", "2026-11-30").key, "custom");
  const zero = { services: 0, services_done: 0, service_categories: [], appointments: 0, appointments_done: 0, housing: 0, treatment: 0, income: 0, grievances_resolved: 0,
    exits_to_housing: 0, people_helped: 0, intakes: 0, cleanouts_done: 0, tents_replaced: 0, beds_reopened: 0, wellness_checks: 0, wellness_rounds: 0, tasks_done: 0, avg_people: null, snapshot_days: 0 };
  assert.equal(groups(zero).length, 0);
  assert.equal(headline(zero).length, 0);
  const g = groups({ ...zero, services_done: 4, services: 6, service_categories: [{ label: "Hygiene", n: 6 }], wellness_checks: 10 });
  assert.deepEqual(g.map((x) => x.key), ["services", "daily"]);
  assert.equal(g[0].lines.length, 3);
});

// Excel link (owner, 2026-12-18: Excel is the priority). Made-up rows only.
import { changedCells, emptyRow, findRow, sections, target, type Grid } from "../lib/ops/excel-sheets.ts";
const g: Grid = { row0: 0, col0: 0,
  values: [["PARTICIPANT GRIEVANCES"], ["Tent Number", "Name", "Date Submitted", "Status", "Notes"], ["A1", "Test Person", 46375, "Open", ""], ["", "", "", "", ""]],
  formulas: [["PARTICIPANT GRIEVANCES"], ["Tent Number", "Name", "Date Submitted", "Status", "Notes"], ["A1", "Test Person", 46375, "Open", "=1+1"], ["", "", "", "", ""]] };
const rec = { id: "x", kind: "grievance" as const, participant_id: null, client_name: "Test Person", uid: "", tent: "A1", day: "2026-12-19", status: "Open", fields: {}, note: "" };

test("excel: finds the row by name and date, and the next empty row", () => {
  const t = target(rec); const [s] = sections(g, t.must);
  assert.equal(s.headerRow, 1);
  assert.equal(findRow(g, s, t, { name: "test person", uid: "", day: "12/19/2026" }), 2);
  assert.equal(emptyRow(g, s, t), 3);
});

test("excel: an app edit writes only the changed cell, never a formula, never over Excel's own change", () => {
  const t = target(rec); const [s] = sections(g, t.must);
  assert.deepEqual(changedCells(g, s, t, rec, { ...rec, status: "Resolved" }, 2).cells, [{ row: 2, col: 3, value: "Resolved" }]);
  assert.equal(changedCells(g, s, t, rec, { ...rec, note: "new" }, 2).cells.length, 0);   // Notes cell holds a formula
  const both = changedCells(g, s, t, { ...rec, status: "In review" }, { ...rec, status: "Resolved" }, 2);
  assert.deepEqual([both.cells.length, both.conflicts], [0, ["Status"]]);
});

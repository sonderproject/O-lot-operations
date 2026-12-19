// App -> the org's real workbook (owner, 2026-12-18: test on a copy first, then the real file).
// Excel is the priority: the sheets keep their own layout, sections, headers and formulas. This
// file says, per tracker kind, which sheet and section an entry goes to and which of that sheet's
// own headers each app value fills (the reverse of scripts/import/trackers_to_sql.py). It never
// adds columns, never writes a formula cell, and only fills cells under headers it knows.
// No `@/` imports: unit tested with node directly.
import type { Kind, Rec } from "./records.ts";

type Col = { h: string[]; v: (r: Rec) => string };
export type Target = {
  sheet: string[];          // sheet names to try (the workbook has "Treatment " with a space)
  must: string;             // a header that marks this sheet's header rows
  section: string;          // section title to fill ("" = the first section)
  name: string[]; uid: string[]; day: string[];   // headers used to recognise an existing row
  cols: Col[];
};

const us = (iso?: string | null) => {
  const m = (iso ?? "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${Number(m[2])}/${Number(m[3])}/${m[1]}` : "";
};
const ampm = (t?: string) => {
  const m = (t ?? "").match(/^(\d{2}):(\d{2})$/);
  if (!m) return "";
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
};
const f = (k: string) => (r: Rec) => (r.fields?.[k] ?? "").trim();
const c = (h: string | string[], v: (r: Rec) => string): Col => ({ h: Array.isArray(h) ? h : [h], v });

export function target(r: Rec): Target {
  const tent = c(["Tent", "Tent #", "Tent Number"], (x) => x.tent);
  const note = c("Notes", (x) => x.note);
  switch (r.kind as Kind) {
    case "service":
      if (f("category")(r) || f("contact")(r) || f("cls")(r)) return {
        sheet: ["Micro-Services Log"], must: "Service Category", section: "",
        name: ["Client Name"], uid: ["Clarity ID"], day: ["Date"],
        cols: [c("Date", (x) => us(x.day)), c("Client Name", (x) => x.client_name), c("Clarity ID", (x) => x.uid),
          c("Service Category", (x) => f("category")(x) || f("item")(x)), c("Contact Method", f("contact")), c("CLS Updated?", f("cls")),
          c("Clarity Status", f("clarity")), c("Next Check-In Due", (x) => us(f("follow_up")(x))), c("Brief Service Note", (x) => x.note)],
      };
      return {
        sheet: ["Services Provided"], must: "Service Requested", section: "",
        name: ["Client Name"], uid: ["Clarity UID"], day: ["Date Requested"],
        cols: [tent, c("Client Name", (x) => x.client_name), c("Clarity UID", (x) => x.uid), c("Date Requested", (x) => us(x.day)),
          c("Service Requested", f("item")), c("Assigned To", f("assigned")), c("Follow-Up Date", (x) => us(f("follow_up")(x))),
          c("Completion Date", (x) => us(f("completed_on")(x))), c("Status", (x) => x.status),
          c("Client Request Completed?", (x) => (x.status === "Completed" ? "Yes" : "")), note],
      };
    case "appointment":
      return {
        sheet: ["CM Appointments"], must: "Appointment Date", section: f("group")(r),
        name: ["Participant"], uid: ["Clarity UID"], day: ["Appointment Date"],
        cols: [tent, c("Participant", (x) => x.client_name), c("Clarity UID", (x) => x.uid), c("Staff Member Referring", f("referred_by")),
          c("Date Referred", (x) => us(f("referred_on")(x))), c("Appointment Date", (x) => us(x.day)), c("Appointment Time", (x) => ampm(f("time")(x))),
          c("Appointment Status", (x) => x.status), note],
      };
    case "housing":
      return {
        sheet: ["Housing Tracker"], must: "Case Manager", section: f("group")(r),
        name: ["Resident Name"], uid: ["Clarity UID"], day: ["Interaction"],
        cols: [tent, c("Resident Name", (x) => x.client_name), c("Clarity UID", (x) => x.uid), c("Interaction", (x) => us(x.day)),
          c("Case Manager", f("case_manager")), c("Outside CM", f("outside_cm")), note, c("Status", (x) => x.status)],
      };
    case "grievance":
      return {
        sheet: ["Participant Grievances"], must: "Date Submitted", section: "",
        name: ["Name"], uid: [], day: ["Date Submitted"],
        cols: [tent, c("Name", (x) => x.client_name), c("Date Submitted", (x) => us(x.day)), c("Status", (x) => x.status), note],
      };
    case "treatment": {
      const group = f("group")(r) || "Other treatment";
      const g = group.toLowerCase();
      const base = { sheet: ["Treatment ", "Treatment"], must: "Client Name", section: group, name: ["Client Name"] };
      if (g === "high needs clients") // this section's columns are shifted in the sheet: UID under "Primary Need", need under "Notes"
        return { ...base, uid: ["Primary Need"], day: [], cols: [tent, c("Client Name", (x) => x.client_name), c("Primary Need", (x) => x.uid), c("Assigned Staff", f("assigned")), c("Notes", f("need"))] };
      if (g === "connected to services")
        return { ...base, uid: [], day: ["Connection Date"], cols: [tent, c("Client Name", (x) => x.client_name), c("Referring staff", f("assigned")), c("Connection Date", (x) => us(x.day)), c("Resource / Service", f("need"))] };
      return { ...base, uid: ["Clarity ID"], day: ["Admission / Referral Date"], cols: [tent, c("Client Name", (x) => x.client_name), c("Clarity ID", (x) => x.uid), c("Admission / Referral Date", (x) => us(x.day)), c("Facility / Program", f("need"))] };
    }
    case "income":
      return {
        sheet: ["Income tracker"], must: "Income Source", section: "",
        name: ["Resident Name"], uid: ["Clarity UID"], day: ["Date of Contact"],
        cols: [tent, c("Resident Name", (x) => x.client_name), c("Clarity UID", (x) => x.uid), c("Date of Contact", (x) => us(x.day)),
          c("Action Category", (x) => x.status), c("Income Source", f("source")), c("Monthly Income", f("monthly")),
          c("WRP / Certifications", f("wrp")), c("Benefits", f("benefits")), c(["Needs Benefits/ Restart", "Needs Benefits / Restart"], f("needs"))],
      };
    case "exit":
      return {
        sheet: ["Exits"], must: "Reason for Exit", section: "",
        name: ["Resident Name"], uid: ["Clarity UID"], day: ["Exit Date"],
        cols: [tent, c("Resident Name", (x) => x.client_name), c("Clarity UID", (x) => x.uid), c("Intake Date", (x) => us(f("intake_on")(x))),
          c("Exit Date", (x) => us(x.day)), c("Reason for Exit", f("reason")), c("Suspension Time", f("suspension")), c("Clarity", f("clarity")), note],
      };
    case "suspension":
      return {
        sheet: ["Suspensions"], must: "Client UID", section: "",
        name: ["Client Name"], uid: ["Client UID"], day: ["Suspension Start Date"],
        cols: [c("Client Name", (x) => x.client_name), c("Client UID", (x) => x.uid), c("Suspension Start Date", (x) => us(x.day)),
          c("Suspension End Date", (x) => us(f("end_on")(x))), c("Reason for Suspension", f("reason")),
          c("O Lot Tier", (x) => (f("tier")(x) ? `Tier ${f("tier")(x)}` : "")), note, c("Intake Date", (x) => us(f("intake_on")(x)))],
      };
  }
  throw new Error("Unknown kind");
}

// ---- Reading a sheet's used range (values + formulas, as Microsoft Graph returns them) ----

export type Grid = { row0: number; col0: number; values: unknown[][]; formulas: unknown[][] };
export type Section = { title: string; headerRow: number; first: number; last: number; cols: Map<string, number> };

const txt = (v: unknown) => (v === null || v === undefined ? "" : String(v)).trim();
const titleCase = (s: string) => { s = s.trim().replace(/:$/, ""); return s === s.toUpperCase() ? s[0] + s.slice(1).toLowerCase() : s; };

/** Sections of a sheet, found like the importer: a header row holds `must`; a lone ALL-CAPS cell is a section title. Rows are 0-based grid indexes. */
export function sections(g: Grid, must: string): Section[] {
  const out: Section[] = [];
  let title = "";
  let cur: Section | null = null;
  g.values.forEach((row, i) => {
    const cells = row.map(txt);
    const filled = cells.filter(Boolean);
    if (cells.some((x) => x.toLowerCase() === must.toLowerCase())) {
      if (cur) cur.last = i - 1;
      const cols = new Map<string, number>();
      cells.forEach((x, j) => { if (x && !cols.has(x.toLowerCase())) cols.set(x.toLowerCase(), j); });
      cur = { title, headerRow: i, first: i + 1, last: g.values.length - 1, cols };
      out.push(cur);
      return;
    }
    if (filled.length === 1 && filled[0] === filled[0].toUpperCase() && /[A-Z]/.test(filled[0]) && !/\d/.test(filled[0])) {
      if (cur) { cur.last = i - 1; cur = null; }
      title = titleCase(filled[0]);
    }
  });
  return out;
}

const colOf = (s: Section, names: string[]) => { for (const n of names) { const j = s.cols.get(n.toLowerCase()); if (j !== undefined) return j; } return -1; };
const isFormula = (g: Grid, i: number, j: number) => typeof g.formulas[i]?.[j] === "string" && (g.formulas[i][j] as string).startsWith("=");

/** A cell's value in the same form toSheet writes it (dates as M/D/YYYY), to compare and match. */
export function norm(v: unknown): string {
  if (typeof v === "number" && v > 20000 && v < 80000 && Number.isInteger(v)) {   // Excel date serial
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    return `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()}`;
  }
  if (typeof v === "number" && v >= 0 && v < 1) {   // Excel time fraction
    const m = Math.round(v * 1440), h = Math.floor(m / 60);
    return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  }
  const s = txt(v).replace(/\s+/g, " ");
  const d = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (d) return `${Number(d[1])}/${Number(d[2])}/${d[3].length === 2 ? "20" + d[3] : d[3]}`;
  return s.toLowerCase() === "true" ? "TRUE" : s.toLowerCase() === "false" ? "FALSE" : s;
}
const same = (a: unknown, b: unknown) => norm(a).toLowerCase() === norm(b).toLowerCase();

/** Pick the section: the one titled like t.section, else the first one. */
export function pickSection(secs: Section[], want: string): Section | null {
  if (!secs.length) return null;
  const w = want.trim().toLowerCase();
  return (w && secs.find((s) => s.title.toLowerCase() === w)) || secs[0];
}

export type Ident = { name: string; uid: string; day: string };
export const identOf = (r: Rec): Ident => ({ name: r.client_name ?? "", uid: r.uid ?? "", day: us(r.day) });

/** The grid row (0-based) in this section that is this entry: same name, and same UID/date where both sides have one. */
export function findRow(g: Grid, s: Section, t: Target, id: Ident): number {
  const jn = colOf(s, t.name), ju = colOf(s, t.uid), jd = colOf(s, t.day);
  if (jn < 0 || !id.name.trim()) return -1;
  for (let i = s.first; i <= s.last; i++) {
    const row = g.values[i] ?? [];
    if (!same(row[jn], id.name)) continue;
    if (ju >= 0 && id.uid && txt(row[ju]) && !same(row[ju], id.uid)) continue;
    if (jd >= 0 && id.day && txt(row[jd]) && !same(row[jd], id.day)) continue;
    return i;
  }
  return -1;
}

export type Cell = { row: number; col: number; value: string };

/** The cells to write for this entry in grid row i: only known headers, never a formula cell, only where the value differs.
 *  blanksOnly: only fill empty cells (rows that already exist in the sheet). */
export function cellsFor(g: Grid, s: Section, t: Target, r: Rec, i: number, blanksOnly = false): Cell[] {
  const out: Cell[] = [];
  for (const col of t.cols) {
    const j = colOf(s, col.h);
    if (j < 0 || isFormula(g, i, j)) continue;
    const v = col.v(r);
    const cur = g.values[i]?.[j];
    if (same(cur, v)) continue;
    if (!v && !txt(cur)) continue;
    if (blanksOnly && txt(cur)) continue;   // a row already in Excel: never overwrite what's there
    out.push({ row: i, col: j, value: v });
  }
  return out;
}

/** An edit made in the app to a row already in the sheet: only the cells whose app value changed
 *  (before -> after). A cell is left alone, and listed as a conflict, if Excel no longer holds the old
 *  value (someone changed it there too): Excel is the priority. Never a formula cell. */
export function changedCells(g: Grid, s: Section, t: Target, before: Rec, after: Rec, i: number): { cells: Cell[]; conflicts: string[] } {
  const cells: Cell[] = [], conflicts: string[] = [];
  for (const col of t.cols) {
    const j = colOf(s, col.h);
    if (j < 0 || isFormula(g, i, j)) continue;
    const was = col.v(before), now = col.v(after);
    if (was === now) continue;
    const cur = g.values[i]?.[j];
    if (same(cur, now)) continue;
    if (txt(cur) && !same(cur, was)) { conflicts.push(col.h[0]); continue; }
    cells.push({ row: i, col: j, value: now });
  }
  return { cells, conflicts };
}

/** First empty row in the section (every known, non-formula column blank), limited to rows lo..hi. -1 if none. */
export function emptyRow(g: Grid, s: Section, t: Target, lo = s.first, hi = s.last): number {
  const js = t.cols.map((c) => colOf(s, c.h)).filter((j) => j >= 0);
  for (let i = Math.max(lo, s.first); i <= Math.min(hi, s.last); i++) {
    if (js.every((j) => isFormula(g, i, j) || !txt(g.values[i]?.[j]))) return i;
  }
  return -1;
}

// ---- A1 addresses ----

export function colName(n: number): string { let s = ""; n += 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
export function colNum(s: string): number { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; }
/** "Sheet1!B3:K40" or "'Treatment '!A1:E9" -> 0-based start/end. */
export function parseAddress(a: string): { r0: number; c0: number; r1: number; c1: number } {
  const ref = a.includes("!") ? a.slice(a.lastIndexOf("!") + 1) : a;
  const [p, q = p] = ref.replace(/\$/g, "").split(":");
  const m1 = p.match(/^([A-Z]+)(\d+)$/i)!, m2 = q.match(/^([A-Z]+)(\d+)$/i)!;
  return { r0: Number(m1[2]) - 1, c0: colNum(m1[1]), r1: Number(m2[2]) - 1, c1: colNum(m2[1]) };
}

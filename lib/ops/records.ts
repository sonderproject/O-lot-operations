// Roster trackers (owner's exception to the client-data rule, 2026-12-16). One table, `records`;
// each kind's fields are defined here and drive the forms, lists, exports and Clarity notes.
// No `@/` imports: this file is unit tested with node directly.

export type Kind = "service" | "appointment" | "housing" | "grievance" | "treatment" | "income" | "exit" | "suspension";
export type FieldType = "text" | "long" | "date" | "time" | "select" | "number";
// list: a dropdown list Admin edits (public.choices), with "Other" to type a new answer.
// staff: a dropdown of current staff names, with "Other".
export type Field = { key: string; label: string; type: FieldType; options?: string[]; max?: number; list?: string; staff?: boolean };
export type KindDef = {
  kind: Kind; label: string; one: string; sheet: string;
  dayLabel: string;            // what the main date means for this kind
  statuses: string[];          // empty = no status
  fields: Field[];             // kind-specific fields (stored in records.fields)
  adminOnly?: boolean;          // only Admin adds or changes (exits, suspensions: owner, 2026-12-17)
};
export type Rec = {
  id: string; kind: Kind; participant_id: string | null; client_name: string; uid: string; tent: string;
  day: string | null; status: string; fields: Record<string, string>; note: string;
  created_at?: string; updated_at?: string;
};

// From the roster's Lists sheet.
export const SERVICE_CATEGORIES = ["Community Queue Check-In", "Transportation / Bus Pass", "Basic Needs / Hygiene / Food",
  "Vital Documents Assistance", "Benefits Navigation", "Brief Case Management / Phone Contact", "Referral / Warm Handoff"];
export const CONTACT_METHODS = ["In-Person", "Phone", "Text/Email", "Collateral/Partner"];
export const YES_NO_NA = ["Yes", "No", "N/A"];
export const CLARITY_STATUS = ["Pending Entry", "Logged in Clarity", "Needs Follow-Up"];
export const TREATMENT_SECTIONS = ["High needs clients", "Connected to services", "Detox / sober living", "Hospital", "Hospice care",
  "Mental health facility", "Other treatment"];
export const INCOME_ACTIONS = ["No income", "Already has income", "Has income/Disability", "Has benefits", "Needs benefits / restart",
  "Connect to benefits", "Benefits restart", "Connect WRP", "Already in WRP"];

export const KINDS: KindDef[] = [
  { kind: "service", label: "Services", one: "service", sheet: "Services Provided + Micro-Services Log", dayLabel: "Date",
    statuses: ["Open", "In progress", "Order placed", "Provided", "Completed"],
    fields: [
      { key: "category", label: "Category", type: "select", options: SERVICE_CATEGORIES },
      { key: "item", label: "Service requested / provided", type: "text", max: 200, list: "service_item" },
      { key: "contact", label: "Contact method", type: "select", options: CONTACT_METHODS },
      { key: "assigned", label: "Assigned to", type: "text", max: 80, staff: true },
      { key: "follow_up", label: "Follow-up / next check-in", type: "date" },
      { key: "completed_on", label: "Completed on", type: "date" },
      { key: "cls", label: "CLS updated?", type: "select", options: YES_NO_NA },
      { key: "clarity", label: "Clarity status", type: "select", options: CLARITY_STATUS },
    ] },
  { kind: "appointment", label: "CM appointments", one: "appointment", sheet: "CM Appointments", dayLabel: "Appointment date",
    statuses: ["Scheduled", "Completed", "Missed", "Rescheduled", "Cancelled"],
    fields: [
      { key: "group", label: "Appointment type", type: "text", max: 80, list: "appt_type" },
      { key: "time", label: "Time", type: "time" },
      { key: "referred_by", label: "Staff referring", type: "text", max: 80, staff: true },
      { key: "referred_on", label: "Date referred", type: "date" },
    ] },
  { kind: "housing", label: "Housing", one: "housing entry", sheet: "Housing Tracker", dayLabel: "Interaction date",
    statuses: ["Needs to be completed", "In progress", "Completed"],
    fields: [
      { key: "group", label: "Program / section", type: "text", max: 80, list: "housing_program" },
      { key: "case_manager", label: "Case manager", type: "text", max: 80, staff: true },
      { key: "outside_cm", label: "Outside CM", type: "text", max: 80, list: "outside_cm" },
    ] },
  { kind: "grievance", label: "Grievances", one: "grievance", sheet: "Participant Grievances", dayLabel: "Date submitted",
    statuses: ["Open", "In review", "Resolved"], fields: [] },
  { kind: "treatment", label: "Treatment", one: "treatment entry", sheet: "Treatment", dayLabel: "Connection / admission date",
    statuses: [],
    fields: [
      { key: "group", label: "Section", type: "select", options: TREATMENT_SECTIONS },
      { key: "need", label: "Primary need / resource / facility", type: "text", max: 160, list: "treatment_need" },
      { key: "assigned", label: "Assigned / referring staff", type: "text", max: 80, staff: true },
    ] },
  { kind: "income", label: "Income & benefits", one: "income entry", sheet: "Income tracker", dayLabel: "Date of contact",
    statuses: INCOME_ACTIONS,
    fields: [
      { key: "source", label: "Income source", type: "text", max: 80, list: "income_source" },
      { key: "monthly", label: "Monthly income ($)", type: "number" },
      { key: "wrp", label: "WRP / certifications", type: "text", max: 120 },
      { key: "benefits", label: "Benefits", type: "text", max: 120, list: "benefits" },
      { key: "needs", label: "Needs benefits / restart", type: "text", max: 120 },
    ] },
  { kind: "exit", label: "Exits", one: "exit", sheet: "Exits", dayLabel: "Exit date", adminOnly: true,
    statuses: [],
    fields: [
      { key: "reason", label: "Reason for exit", type: "text", max: 200, list: "exit_reason" },
      { key: "suspension", label: "Suspension time", type: "text", max: 60, list: "suspension_time" },
      { key: "intake_on", label: "Intake date", type: "date" },
      { key: "clarity", label: "Exited in Clarity?", type: "select", options: ["Yes", "No"] },
    ] },
  { kind: "suspension", label: "Suspensions", one: "suspension", sheet: "Suspensions", dayLabel: "Start date", adminOnly: true,
    statuses: ["Active", "Ended", "Appeal approved"],
    fields: [
      { key: "end_on", label: "End date", type: "date" },
      { key: "reason", label: "Reason for suspension", type: "text", max: 200, list: "suspension_reason" },
      { key: "tier", label: "Tier", type: "select", options: ["II", "V"] },
      { key: "intake_on", label: "Intake date", type: "date" },
    ] },
];
export const KIND = Object.fromEntries(KINDS.map((k) => [k.kind, k])) as Record<Kind, KindDef>;
export const isKind = (k: unknown): k is Kind => typeof k === "string" && k in KIND;

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-16" -> "12/16/2026" (Clarity's date style). */
export function usDate(d?: string | null): string {
  if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return "";
  const [y, m, day] = d.slice(0, 10).split("-");
  return `${Number(m)}/${Number(day)}/${y}`;
}
export const shortDate = (d?: string | null) => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? `${MON[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}` : "");
export function clock(t?: string): string {
  if (!t || !/^\d{1,2}:\d{2}/.test(t)) return "";
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
/** Shows a field value as text (dates and times formatted). */
export function show(f: Field, v?: string): string {
  if (!v) return "";
  if (f.type === "date") return usDate(v);
  if (f.type === "time") return clock(v);
  if (f.type === "number") return f.key === "monthly" ? `$${v}` : v;
  return v;
}
const end = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

/**
 * A short, objective note to paste into Clarity, in the style of the roster's Post Reference Matrix:
 * who (name + Clarity UID), date, category, what was done, then status / next step.
 */
export function clarityNote(r: Rec): string {
  const f = r.fields ?? {};
  const who = [r.client_name, r.uid && `(Clarity UID ${r.uid})`].filter(Boolean).join(" ");
  const date = usDate(r.day) || usDate(r.created_at);
  const lines: string[] = [];
  const head = (cat: string) => [date, cat].filter(Boolean).join(" · ");
  switch (r.kind) {
    case "service": {
      lines.push(head(f.category || "Service"));
      lines.push(end(`${f.item ? `${f.item}` : "Service"} for ${who || "participant"}${r.tent ? `, tent ${r.tent}` : ""}${f.contact ? ` (${f.contact.toLowerCase()})` : ""}`));
      if (r.note) lines.push(end(r.note));
      const next = [r.status && `Status: ${r.status}`, f.assigned && `assigned to ${f.assigned}`, f.follow_up && `follow-up ${usDate(f.follow_up)}`, f.completed_on && `completed ${usDate(f.completed_on)}`].filter(Boolean);
      if (next.length) lines.push(end(next.join(", ")));
      break;
    }
    case "appointment":
      lines.push(head(`CM appointment${f.group ? ` (${f.group})` : ""}`));
      lines.push(end(`${who || "Participant"}${r.tent ? `, tent ${r.tent}` : ""}: appointment ${r.day ? `on ${usDate(r.day)}` : ""}${f.time ? ` at ${clock(f.time)}` : ""}${f.referred_by ? `, referred by ${f.referred_by}` : ""}${f.referred_on ? ` on ${usDate(f.referred_on)}` : ""}`.replace(/ {2,}/g, " ")));
      if (r.note) lines.push(end(r.note));
      if (r.status) lines.push(end(`Status: ${r.status}`));
      break;
    case "housing":
      lines.push(head(`Housing${f.group ? ` (${f.group})` : ""}`));
      lines.push(end(`Housing interaction with ${who || "participant"}${r.tent ? `, tent ${r.tent}` : ""}${f.case_manager ? `; case manager ${f.case_manager}` : ""}${f.outside_cm ? `; outside CM ${f.outside_cm}` : ""}`));
      if (r.note) lines.push(end(r.note));
      if (r.status) lines.push(end(`Status: ${r.status}`));
      break;
    case "grievance":
      lines.push(head("Participant grievance"));
      lines.push(end(`Grievance submitted by ${who || "participant"}${r.tent ? `, tent ${r.tent}` : ""}`));
      if (r.note) lines.push(end(r.note));
      if (r.status) lines.push(end(`Status: ${r.status}`));
      break;
    case "treatment":
      lines.push(head(`Treatment${f.group ? ` (${f.group})` : ""}`));
      lines.push(end(`${who || "Participant"}${r.tent ? `, tent ${r.tent}` : ""}${f.need ? `: primary need ${f.need}` : ""}${f.assigned ? `; assigned staff ${f.assigned}` : ""}`));
      if (r.note) lines.push(end(r.note));
      break;
    case "income":
      lines.push(head("Income / benefits"));
      lines.push(end(`${who || "Participant"}${r.tent ? `, tent ${r.tent}` : ""}: ${[f.source && `income source ${f.source}`, f.monthly && `monthly $${f.monthly}`, f.benefits && `benefits ${f.benefits}`, f.wrp && `WRP ${f.wrp}`].filter(Boolean).join(", ") || "income reviewed"}`));
      if (f.needs) lines.push(end(`Needs: ${f.needs}`));
      if (r.note) lines.push(end(r.note));
      if (r.status) lines.push(end(`Action: ${r.status}`));
      break;
    case "suspension":
      lines.push(head("Suspension"));
      lines.push(end(`${who || "Participant"}${r.tent ? `, tent ${r.tent}` : ""} suspended${r.day ? ` from ${usDate(r.day)}` : ""}${f.end_on ? ` to ${usDate(f.end_on)}` : ""}${f.reason ? `: ${f.reason}` : ""}${f.tier ? ` (Tier ${f.tier})` : ""}`));
      if (r.note) lines.push(end(r.note));
      if (r.status) lines.push(end(`Status: ${r.status}`));
      break;
    case "exit":
      lines.push(head("Program exit"));
      lines.push(end(`${who || "Participant"}${r.tent ? `, tent ${r.tent}` : ""} exited${f.reason ? `: ${f.reason}` : ""}${f.suspension ? `; suspension ${f.suspension}` : ""}${f.intake_on ? `; intake ${usDate(f.intake_on)}` : ""}`));
      if (r.note) lines.push(end(r.note));
      break;
  }
  return lines.filter(Boolean).join("\n");
}

/** Headers and rows for an export of one kind (shared columns, then the kind's fields). */
export function exportRows(kind: Kind, rows: Rec[]): { headers: string[]; body: string[][] } {
  const def = KIND[kind];
  const headers = ["Tent", "Client", "Clarity UID", def.dayLabel, ...(def.statuses.length ? [kind === "income" ? "Action category" : "Status"] : []), ...def.fields.map((f) => f.label), "Notes"];
  const body = rows.map((r) => [r.tent, r.client_name, r.uid, usDate(r.day), ...(def.statuses.length ? [r.status] : []), ...def.fields.map((f) => show(f, r.fields?.[f.key])), r.note]);
  return { headers, body };
}

/** Reads a submitted form into a record's columns, keeping only known fields and options. */
export function readRecordForm(kind: Kind, get: (k: string) => string): { day: string | null; status: string; fields: Record<string, string>; note: string } {
  const def = KIND[kind];
  const day = get("day");
  const status = get("status");
  const fields: Record<string, string> = {};
  for (const f of def.fields) {
    let v = get(`f_${f.key}`).trim().slice(0, f.max ?? 200);
    if (f.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(v)) v = "";
    if (f.type === "time" && !/^\d{2}:\d{2}$/.test(v)) v = "";
    if (f.type === "number") v = /^\d{1,7}(\.\d{1,2})?$/.test(v) ? v : "";
    if (f.type === "select" && !f.options?.includes(v)) v = "";
    if (v) fields[f.key] = v;
  }
  return {
    day: /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null,
    status: def.statuses.includes(status) ? status : "",
    fields,
    note: get("note").trim().slice(0, 2000),
  };
}

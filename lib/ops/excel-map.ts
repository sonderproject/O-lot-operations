// Excel sync layout (owner, 2026-12-17: two-way, back end now, Microsoft connection later).
// Owner rule (2026-12-18): the org's Excel sheets are the priority. Never change their layout,
// wording, columns or formulas, and never invent data. The sync only adds or updates the tracked
// data in existing columns. So no helper columns go into the sheets: each tracker kind is one
// sheet with exactly the columns of "Download as Excel", and which app entry a sheet row is
// stays on the app side (the connector keeps that link, matched by rowKey below).
// The connector writes rows with toSheetRow and reads edited rows back with fromSheetRow, then
// hands those to public.excel_apply (server only), which keeps both-sides edits as conflicts.
// No `@/` imports: unit tested with node directly.
import { KIND, exportRows, type Kind, type Rec } from "./records.ts";

/** The sheet name and column headers for one tracker kind (exactly the sheet's own columns). */
export function sheetLayout(kind: Kind): { sheet: string; headers: string[] } {
  return { sheet: KIND[kind].sheet, headers: exportRows(kind, []).headers };
}

/** One app entry as a sheet row (same order as sheetLayout). */
export function toSheetRow(kind: Kind, r: Rec): string[] {
  return exportRows(kind, [r]).body[0];
}

/** A row's identity from its own data (Clarity UID, date, tent, client), so the app can tell
 *  which entry a sheet row is without adding an ID column to the sheet. */
export function rowKey(kind: Kind, headers: string[], values: unknown[]): string {
  const at = (h: string) => { const i = headers.indexOf(h); return i < 0 ? "" : String(values[i] ?? "").trim().toLowerCase(); };
  return [kind, at("Clarity UID"), at(KIND[kind].dayLabel), at("Tent"), at("Client")].join("|");
}

const isoFromUs = (v: string): string => {
  const m = v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : "";
};
const time24 = (v: string): string => {
  const m = v.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return "";
  let h = Number(m[1]) % 12;
  if (!m[3]) h = Number(m[1]);
  else if (m[3].toUpperCase() === "PM") h += 12;
  return h < 24 ? `${String(h).padStart(2, "0")}:${m[2]}` : "";
};

export type ApplyRow = { app_id: string | null; modified_at: string | null; tent: string; client_name: string; uid: string; day: string; status: string; fields: Record<string, string>; note: string };

/** A row read from the sheet (matched by header name, so column order may change) as excel_apply input. */
export function fromSheetRow(kind: Kind, headers: string[], values: unknown[], modifiedAt?: string | null, appId?: string | null): ApplyRow {
  const def = KIND[kind];
  const at = (h: string) => { const i = headers.indexOf(h); return i < 0 ? "" : String(values[i] ?? "").trim(); };
  const fields: Record<string, string> = {};
  for (const f of def.fields) {
    let v = at(f.label);
    if (f.type === "date") v = isoFromUs(v);
    else if (f.type === "time") v = time24(v);
    else if (f.type === "number") v = v.replace(/[$,]/g, "");
    else if (f.type === "select" && v && !f.options?.includes(v)) v = "";
    v = v.slice(0, f.max ?? 200);
    if (v) fields[f.key] = v;
  }
  const status = def.statuses.length ? at(kind === "income" ? "Action category" : "Status") : "";
  const id = appId ?? "";
  return {
    app_id: /^[0-9a-f-]{36}$/.test(id) ? id : null,
    modified_at: modifiedAt ?? null,
    tent: at("Tent").toUpperCase().slice(0, 20),
    client_name: at("Client").slice(0, 160),
    uid: at("Clarity UID").slice(0, 60),
    day: isoFromUs(at(def.dayLabel)),
    status: def.statuses.includes(status) ? status : "",
    fields,
    note: at("Notes").slice(0, 2000),
  };
}

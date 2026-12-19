// The part of the Excel link that talks to the workbook (split out of excel-push.ts so it can be
// tested against a stand-in for Microsoft Graph). Excel is the priority (owner, 2026-12-18): only
// cells under headers the app knows, one cell at a time, never a formula cell. A new entry goes into
// its section's next empty row (or a new row of the section's Excel table). An app edit to a row
// already in Excel writes only the cells the app changed, and keeps any cell changed in Excel too.
// Removals are listed for a person, never deleted. No `@/` imports: unit tested with node directly.
import type { Rec } from "./records.ts";
import { MsError } from "./ms-graph.ts";
import { cellsFor, changedCells, colName, emptyRow, findRow, identOf, parseAddress, pickSection, sections, target, type Cell, type Grid, type Ident, type Section, type Target } from "./excel-sheets.ts";

export type Report = { at: string; added: number; updated: number; same: number; notes: string[] };
export type GraphLike = { session: string; call<T = unknown>(method: string, path: string, body?: unknown): Promise<T> };
/** One app entry waiting to go out: its latest state, what it looked like before the waiting edits, and where the app last wrote it. */
export type Item = { rid: string; ids: number[]; action: string; first: string; rec?: Rec; was?: Rec; mapped?: { sheet: string; ident: Ident } };

export async function writeEntries(g: GraphLike, base: string, items: Item[], report: Report,
  saveMap: (rid: string, sheet: string, ident: Ident) => Promise<unknown>): Promise<{ done: number[]; stopError: string | null }> {
  const sheets = new Map<string, { id: string; name: string }>();
  try {
    const ws = await g.call<{ value: { id: string; name: string }[] }>("GET", `${base}/worksheets?$select=id,name`);
    for (const w of ws.value) sheets.set(w.name, w);
  } catch (e) { return { done: [], stopError: e instanceof MsError ? e.message : "Could not read the workbook." }; }

  const grids = new Map<string, Grid>();
  const loadGrid = async (wsId: string): Promise<Grid> => {
    const u = await g.call<{ address: string; values: unknown[][]; formulas: unknown[][] }>("GET", `${base}/worksheets/${encodeURIComponent(wsId)}/usedRange?$select=address,values,formulas`);
    const a = parseAddress(u.address);
    const gr = { row0: a.r0, col0: a.c0, values: u.values, formulas: u.formulas };
    grids.set(wsId, gr);
    return gr;
  };
  const writeCells = async (wsId: string, gr: Grid, cells: Cell[]) => {
    for (const c of cells) {
      const addr = `${colName(gr.col0 + c.col)}${gr.row0 + c.row + 1}`;
      await g.call("PATCH", `${base}/worksheets/${encodeURIComponent(wsId)}/range(address='${addr}')`, { values: [[c.value]] });
      (gr.values[c.row] ??= [])[c.col] = c.value;
      (gr.formulas[c.row] ??= [])[c.col] = c.value;
    }
  };
  // The Excel table whose header row is this section's header row, if any.
  const tableFor = async (wsId: string, gr: Grid, sec: Section) => {
    const t = await g.call<{ value: { id: string }[] }>("GET", `${base}/worksheets/${encodeURIComponent(wsId)}/tables?$select=id`);
    for (const tb of t.value) {
      const r = await g.call<{ address: string }>("GET", `${base}/tables/${encodeURIComponent(tb.id)}/range?$select=address`);
      const a = parseAddress(r.address);
      if (a.r0 - gr.row0 === sec.headerRow) return { id: tb.id, first: a.r0 - gr.row0 + 1, last: a.r1 - gr.row0, cols: a.c1 - a.c0 + 1, c0: a.c0 - gr.col0 };
    }
    return null;
  };

  const done: number[] = [];
  let stopError: string | null = null;
  for (const e of items) {
    const { rid, rec: r, was, mapped: m } = e;
    try {
      if (e.action === "delete" || !r) {
        report.notes.push(`An entry removed in the app${m ? ` (sheet "${m.sheet}")` : ""} was not removed from Excel. Remove it there by hand if needed.`);
        done.push(...e.ids);
        continue;
      }
      const t: Target = target(r);
      const sheetName = t.sheet.find((n) => sheets.has(n));
      if (!sheetName) { report.notes.push(`No sheet named "${t.sheet[0]}" in this workbook: one ${r.kind} entry not written.`); done.push(...e.ids); continue; }
      // An app edit that changes nothing the sheet holds: nothing to send.
      if (was && e.first !== "insert" && t.cols.every((c) => c.v(was) === c.v(r))) { report.same++; done.push(...e.ids); continue; }
      const ws = sheets.get(sheetName)!;
      const gr = grids.get(ws.id) ?? (await loadGrid(ws.id));
      const secs = sections(gr, t.must);
      const sec = pickSection(secs, t.section);
      if (!sec) { report.notes.push(`Sheet "${sheetName}" has no "${t.must}" header row: one entry not written.`); done.push(...e.ids); continue; }
      // Find the row: where the app last wrote it, else this entry as it is now.
      const idents = [m?.ident, was && identOf(was), identOf(r)].filter(Boolean) as Ident[];
      let row = -1;
      for (const s2 of [sec, ...secs.filter((x) => x !== sec)]) {
        for (const id of idents) { row = findRow(gr, s2, t, id); if (row >= 0) break; }
        if (row < 0) continue;
        // Existing row. An app edit writes only the cells the app changed; with no edit to go by
        // (e.g. typed in both places), only empty cells are filled. Never overwrites Excel's own changes.
        let cells: Cell[];
        if (was) {
          const ch = changedCells(gr, s2, t, was, r, row);
          cells = ch.cells;
          if (ch.conflicts.length) report.notes.push(`Sheet "${sheetName}" row ${gr.row0 + row + 1}: ${ch.conflicts.map((h) => `"${h}"`).join(", ")} changed in Excel too, so Excel's value was kept.`);
        } else cells = cellsFor(gr, s2, t, r, row, true);
        if (cells.length) { await writeCells(ws.id, gr, cells); report.updated++; } else report.same++;
        break;
      }
      if (row < 0 && e.first !== "insert") {
        // An older entry whose row can't be found (changed in Excel?): never add a second copy.
        report.notes.push(`One ${r.kind} entry changed in the app wasn't found in sheet "${sheetName}" (its name, UID or date differ there), so it wasn't written. Update it in Excel by hand.`);
        done.push(...e.ids);
        continue;
      }
      if (row < 0) {
        const tb = await tableFor(ws.id, gr, sec);
        const slot = tb ? emptyRow(gr, sec, t, tb.first, tb.last) : emptyRow(gr, sec, t);
        if (slot >= 0) {
          await writeCells(ws.id, gr, cellsFor(gr, sec, t, r, slot));
          row = slot;
        } else if (tb && !gr.formulas.slice(tb.first, tb.last + 1).some((fr) => fr?.some((v) => typeof v === "string" && v.startsWith("=")))) {
          const vals: string[] = Array(tb.cols).fill("");
          for (const col of t.cols) { const j = col.h.map((h) => sec.cols.get(h.toLowerCase())).find((x) => x !== undefined); if (j !== undefined && j - tb.c0 >= 0 && j - tb.c0 < tb.cols) vals[j - tb.c0] = col.v(r); }
          await g.call("POST", `${base}/tables/${encodeURIComponent(tb.id)}/rows/add`, { values: [vals] });
          grids.delete(ws.id);   // rows below moved: read the sheet again next time
          row = 0;
        } else {
          report.notes.push(`Sheet "${sheetName}"${sec.title ? `, section "${sec.title}"` : ""} has no empty row left: add rows in Excel, then it will try again.`);
          stopError = `No empty row in "${sheetName}".`;
          continue;   // stays queued
        }
        report.added++;
      }
      await saveMap(rid, sheetName, identOf(r));
      done.push(...e.ids);
    } catch (err) {
      if (err instanceof MsError && !err.retry) { report.notes.push(err.message); stopError = err.message; break; }
      stopError = err instanceof MsError ? err.message : "Something went wrong writing to Excel. It will try again.";
      break;
    }
  }
  return { done, stopError };
}

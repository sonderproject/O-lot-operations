import { adminClient } from "@/lib/supabase/server";
import type { Rec } from "@/lib/ops/records";
import { Graph, MsError, refreshTokens, seal, unseal, msReady } from "@/lib/ops/ms-graph";
import { cellsFor, colName, emptyRow, findRow, identOf, parseAddress, pickSection, sections, target, type Cell, type Grid, type Ident, type Section, type Target } from "@/lib/ops/excel-sheets";

// Sends tracker changes waiting in sync_outbox to the linked workbook (owner, 2026-12-18).
// Excel is the priority: only cells under headers the app knows are written, one cell at a time,
// never a formula cell; new entries go into the section's next empty row (or a new row of the
// section's Excel table). Removals are not deleted from the sheet: they're listed for a person.
// Roster (tents/participants) and supplies stay queued: no sheet mapping for them yet.

type Report = { at: string; added: number; updated: number; same: number; notes: string[] };
const BATCH = 60;

export async function pushToExcel(): Promise<{ ok: boolean; report?: Report; error?: string; busy?: boolean }> {
  if (!msReady()) return { ok: false, error: "Not set up: Microsoft keys or server key missing in Vercel." };
  const db = adminClient();
  const now = new Date();
  // One run at a time (cron and "Send now" can overlap).
  const { data: claimed } = await db.from("ms_link").update({ running_until: new Date(now.getTime() + 90_000).toISOString(), last_run_at: now.toISOString() })
    .eq("id", 1).or(`running_until.is.null,running_until.lt.${now.toISOString()}`).select("*");
  const link = claimed?.[0];
  if (!link) return { ok: false, busy: true, error: "A send is already running." };
  const report: Report = { at: now.toISOString(), added: 0, updated: 0, same: 0, notes: [] };
  const finish = async (error: string | null) => {
    await db.from("ms_link").update({ running_until: null, last_error: error, last_report: report, ...(error ? {} : { last_ok_at: new Date().toISOString() }) }).eq("id", 1);
    return error ? { ok: false, report, error } : { ok: true, report };
  };
  if (!link.refresh_enc || !link.item_id) return finish("Connect Microsoft and pick the workbook first.");

  const { data: waiting } = await db.from("sync_outbox").select("id,row_id,action").is("sent_at", null).eq("tbl", "records").order("id").limit(BATCH);
  if (!waiting?.length) return finish(null);

  let g: Graph;
  try {
    const t = await refreshTokens(unseal(link.refresh_enc));
    if (t.refresh_token) await db.from("ms_link").update({ refresh_enc: seal(t.refresh_token) }).eq("id", 1);
    g = new Graph(t.access_token);
  } catch (e) {
    return finish(e instanceof MsError ? e.message : "Microsoft sign-in failed. Connect Microsoft again.");
  }
  const base = `/drives/${encodeURIComponent(link.drive_id)}/items/${encodeURIComponent(link.item_id)}/workbook`;

  // Latest change per entry, in queue order.
  const byRow = new Map<string, { ids: number[]; action: string }>();
  for (const w of waiting) { const e = byRow.get(w.row_id) ?? { ids: [] as number[], action: String(w.action) }; e.ids.push(w.id); e.action = w.action; byRow.set(w.row_id, e); }
  const ids = [...byRow.keys()];
  const [{ data: recs }, { data: maps }] = await Promise.all([
    db.from("records").select("id,kind,participant_id,client_name,uid,tent,day,status,fields,note").in("id", ids),
    db.from("excel_row_map").select("record_id,sheet,ident").eq("item_id", link.item_id).in("record_id", ids),
  ]);
  const rec = new Map((recs ?? []).map((r) => [r.id as string, r as Rec]));
  const mapped = new Map((maps ?? []).map((m) => [m.record_id as string, m as { sheet: string; ident: Ident }]));

  try {
    const s = await g.call<{ id: string }>("POST", `${base}/createSession`, { persistChanges: true });
    g.session = s.id;
  } catch (e) {
    return finish(e instanceof MsError ? e.message : "Could not open the workbook.");
  }

  const sheets = new Map<string, { id: string; name: string }>();
  try {
    const ws = await g.call<{ value: { id: string; name: string }[] }>("GET", `${base}/worksheets?$select=id,name`);
    for (const w of ws.value) sheets.set(w.name, w);
  } catch (e) { return finish(e instanceof MsError ? e.message : "Could not read the workbook."); }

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
  for (const [rid, e] of byRow) {
    const r = rec.get(rid);
    try {
      if (e.action === "delete" || !r) {
        const m = mapped.get(rid);
        report.notes.push(`An entry removed in the app${m ? ` (sheet "${m.sheet}")` : ""} was not removed from Excel. Remove it there by hand if needed.`);
        done.push(...e.ids);
        continue;
      }
      const t: Target = target(r);
      const sheetName = t.sheet.find((n) => sheets.has(n));
      if (!sheetName) { report.notes.push(`No sheet named "${t.sheet[0]}" in this workbook: one ${r.kind} entry not written.`); done.push(...e.ids); continue; }
      const ws = sheets.get(sheetName)!;
      const gr = grids.get(ws.id) ?? (await loadGrid(ws.id));
      const secs = sections(gr, t.must);
      const sec = pickSection(secs, t.section);
      if (!sec) { report.notes.push(`Sheet "${sheetName}" has no "${t.must}" header row: one entry not written.`); done.push(...e.ids); continue; }
      // Find the row: where the app last wrote it, else this entry as it is now.
      const m = mapped.get(rid);
      let row = -1;
      for (const s2 of [sec, ...secs.filter((x) => x !== sec)]) {
        if (m) row = findRow(gr, s2, t, m.ident);
        if (row < 0) row = findRow(gr, s2, t, identOf(r));
        if (row >= 0) { const cells = cellsFor(gr, s2, t, r, row, true); /* existing row: fill blanks only, never overwrite the sheet (Excel is the priority) */ if (cells.length) { await writeCells(ws.id, gr, cells); report.updated++; } else report.same++; break; }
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
      await db.from("excel_row_map").upsert({ item_id: link.item_id, record_id: rid, sheet: sheetName, ident: identOf(r), written_at: new Date().toISOString() });
      done.push(...e.ids);
    } catch (err) {
      if (err instanceof MsError && !err.retry) { report.notes.push(err.message); stopError = err.message; break; }
      stopError = err instanceof MsError ? err.message : "Something went wrong writing to Excel. It will try again.";
      break;
    }
  }
  if (done.length) await db.from("sync_outbox").update({ sent_at: new Date().toISOString() }).in("id", done);
  try { await g.call("POST", `${base}/closeSession`); } catch { /* session times out on its own */ }
  return finish(stopError);
}

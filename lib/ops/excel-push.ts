import { adminClient } from "@/lib/supabase/server";
import type { Rec } from "@/lib/ops/records";
import { Graph, MsError, refreshTokens, seal, unseal, msReady } from "@/lib/ops/ms-graph";
import type { Ident } from "@/lib/ops/excel-sheets";
import { writeEntries, type Item, type Report } from "@/lib/ops/excel-write";

// Sends tracker changes waiting in sync_outbox to the linked workbook (owner, 2026-12-18): one run
// at a time, Microsoft sign-in, what changed, then lib/ops/excel-write.ts writes the cells.
// Roster (tents/participants) and supplies stay queued: no sheet mapping for them yet.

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

  const { data: waiting } = await db.from("sync_outbox").select("id,row_id,action,at").is("sent_at", null).eq("tbl", "records").order("id").limit(BATCH);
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
  const byRow = new Map<string, { ids: number[]; action: string; first: string; since: string }>();
  for (const w of waiting) {
    const e = byRow.get(w.row_id) ?? { ids: [] as number[], action: String(w.action), first: String(w.action), since: String(w.at) };
    e.ids.push(w.id); e.action = w.action; byRow.set(w.row_id, e);
  }
  const ids = [...byRow.keys()];
  const since = new Date(Math.min(...[...byRow.values()].map((e) => Date.parse(e.since))) - 5000).toISOString();
  const [{ data: recs }, { data: maps }, { data: audits }] = await Promise.all([
    db.from("records").select("id,kind,participant_id,client_name,uid,tent,day,status,fields,note").in("id", ids),
    db.from("excel_row_map").select("record_id,sheet,ident").eq("item_id", link.item_id).in("record_id", ids),
    // What each entry looked like before the app edits waiting here (the activity log keeps the old row).
    db.from("audit_log").select("at,old_row").eq("tbl", "records").eq("action", "update").gte("at", since).in("new_row->>id", ids).order("at"),
  ]);
  const rec = new Map((recs ?? []).map((r) => [r.id as string, r as Rec]));
  const mapped = new Map((maps ?? []).map((m) => [m.record_id as string, m as { sheet: string; ident: Ident }]));
  const before = new Map<string, Rec>();
  for (const a of audits ?? []) {
    const o = a.old_row as Rec | null;
    const e = o?.id ? byRow.get(o.id) : undefined;
    if (o && e && !before.has(o.id) && Date.parse(a.at as string) >= Date.parse(e.since) - 5000) before.set(o.id, o);
  }

  try {
    const s = await g.call<{ id: string }>("POST", `${base}/createSession`, { persistChanges: true });
    g.session = s.id;
  } catch (e) {
    return finish(e instanceof MsError ? e.message : "Could not open the workbook.");
  }

  const items: Item[] = [...byRow].map(([rid, e]) => ({ rid, ...e, rec: rec.get(rid), was: e.first === "insert" ? undefined : before.get(rid), mapped: mapped.get(rid) }));
  const { done, stopError } = await writeEntries(g, base, items, report,
    async (rid, sheet, ident) => { await db.from("excel_row_map").upsert({ item_id: link.item_id, record_id: rid, sheet, ident, written_at: new Date().toISOString() }); });
  if (done.length) await db.from("sync_outbox").update({ sent_at: new Date().toISOString() }).in("id", done);
  try { await g.call("POST", `${base}/closeSession`); } catch { /* session times out on its own */ }
  return finish(stopError);
}

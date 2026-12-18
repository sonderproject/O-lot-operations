"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/server";
import { Graph, MsError, msReady, refreshTokens, seal, shareId, unseal } from "@/lib/ops/ms-graph";
import { pushToExcel } from "@/lib/ops/excel-push";

// Admin → Excel link (owner, 2026-12-18). Admin only; the tables are server-key only.
const back = (q: string): never => { revalidatePath("/ops/admin/excel"); redirect(`/ops/admin/excel?${q}`); };

/** Paste a workbook's sharing link: the app finds the file with the connected account. */
export async function setFile(fd: FormData) {
  const me = await requireAdmin();
  if (!msReady()) back("err=setup");
  const url = String(fd.get("url") ?? "").trim();
  if (!/^https:\/\/[a-z0-9-]+(\.sharepoint\.com|-my\.sharepoint\.com|\.onedrive\.live\.com|1drv\.ms)\//i.test(url) || url.length > 2000) back("err=link");
  const db = adminClient();
  const { data: l } = await db.from("ms_link").select("refresh_enc").eq("id", 1).maybeSingle();
  if (!l?.refresh_enc) back("err=notconnected");
  let item: { id: string; name: string; webUrl: string; parentReference: { driveId: string } };
  try {
    const t = await refreshTokens(unseal(l!.refresh_enc!));
    if (t.refresh_token) await db.from("ms_link").update({ refresh_enc: seal(t.refresh_token) }).eq("id", 1);
    item = await new Graph(t.access_token).call("GET", `/shares/${shareId(url)}/driveItem?$select=id,name,webUrl,parentReference`);
  } catch (e) {
    return back(e instanceof MsError && /edit access|not found/.test(e.message) ? "err=nofile" : "err=signin");
  }
  if (!/\.xlsx$/i.test(item.name)) back("err=notxlsx");
  // A different workbook starts fresh: which row is which entry belongs to the old file.
  const { error } = await db.from("ms_link").update({
    drive_id: item.parentReference.driveId, item_id: item.id, file_name: item.name, web_url: item.webUrl,
    file_set_by: me.id, file_set_at: new Date().toISOString(), last_error: null,
  }).eq("id", 1);
  back(error ? "err=save" : "ok=file");
}

export async function sendNow() {
  await requireAdmin();
  if (!msReady()) back("err=setup");
  const r = await pushToExcel();
  back(r.ok ? "ok=sent" : r.busy ? "err=busy" : "err=send");
}

export async function disconnect() {
  await requireAdmin();
  if (!msReady()) back("err=setup");
  await adminClient().from("ms_link").update({ account: null, refresh_enc: null, connected_at: null, connected_by: null, last_error: null }).eq("id", 1);
  back("ok=disconnected");
}

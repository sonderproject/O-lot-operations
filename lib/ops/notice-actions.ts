"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { requireAdmin, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { addDays, isDay, shelterNow } from "@/lib/ops/time";
import { cleanFields, pdfSafe, type NoticeField } from "@/lib/ops/notices";

// Notices (owner, 2026-12-17): fill in, print, keep a copy on the client's file, track the deadline.
// TOS notices are Admin only everywhere: row-level security on files, notice_serves and storage (tos/).

const UUID = /^[0-9a-f-]{36}$/;
const CATS = ["form", "notice", "tos", "other"] as const;
type Cat = (typeof CATS)[number];

/** Mark a served notice's deadline as handled (e.g. declutter done). TOS ones: Admin only (RLS). */
export async function resolveNotice(id: string) {
  const me = await requireUser();
  if (!UUID.test(id)) return;
  await (await supabase()).from("notice_serves").update({ resolved_at: new Date().toISOString(), resolved_by: me.id }).eq("id", id);
  revalidatePath("/ops", "layout");
}

/** Admin: save where the fill-in spots go on a PDF template. */
export async function saveNoticeFields(id: string, json: string): Promise<{ ok: boolean }> {
  await requireAdmin();
  if (!UUID.test(id) || json.length > 50_000) return { ok: false };
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return { ok: false }; }
  const { error } = await (await supabase()).from("files").update({ fields: cleanFields(raw) }).eq("id", id).eq("kind", "template");
  revalidatePath("/ops", "layout");
  return { ok: !error };
}

/** Admin: a document's group (moving a file in or out of the Admin-only TOS folder) and deadline. */
export async function saveDocSettings(id: string, fd: FormData) {
  await requireAdmin();
  const back = (q: string) => { revalidatePath("/ops", "layout"); redirect(`/ops/admin?${q}#documents`); };
  if (!UUID.test(id)) back("err=doc");
  const sb = await supabase();
  const { data: f } = await sb.from("files").select("path,category,mime").eq("id", id).eq("kind", "template").maybeSingle();
  if (!f) back("err=doc");
  const category: Cat = CATS.includes(fd.get("category") as Cat) ? (fd.get("category") as Cat) : "form";
  const d = String(fd.get("deadline") ?? "").trim();
  const deadline_days = d === "" ? null : Math.max(0, Math.min(90, Math.round(Number(d)) || 0));
  if ((f!.category === "tos") === (category === "tos")) {
    const { error } = await sb.from("files").update({ category, deadline_days }).eq("id", id);
    back(error ? "err=doc" : "ok=doc");
  }
  // Into or out of tos/: copy the file to the other folder, point the entry at it, remove the old one.
  const { data: blob } = await sb.storage.from("ops-files").download(f!.path);
  if (!blob) back("err=doc");
  const path = `${category === "tos" ? "tos" : "template"}/${crypto.randomUUID()}.${f!.path.split(".").pop()}`;
  const { error: up } = await sb.storage.from("ops-files").upload(path, blob!, { contentType: f!.mime, upsert: false });
  if (up) back("err=doc");
  const { error } = await sb.from("files").update({ category, deadline_days, path }).eq("id", id);
  if (error) { await sb.storage.from("ops-files").remove([path]); back("err=doc"); }
  await sb.storage.from("ops-files").remove([f!.path]);
  back("ok=doc");
}

const usDate = (day: string) => { const [y, m, d] = day.split("-"); return `${m}/${d}/${y}`; };

/** Fill a notice for a client: writes the values onto a copy of the PDF, saves it on the client's file,
 *  records the serve (with its due date) and opens the copy for printing. */
export async function fillNotice(templateId: string, fd: FormData) {
  const me = await requireUser();
  const fail = (e: string): never => redirect(`/ops/forms/fill/${templateId}?err=${e}`);
  if (!UUID.test(templateId)) fail("gone");
  const pid = String(fd.get("pid") ?? "");
  if (!UUID.test(pid)) fail("client");
  const sb = await supabase();
  const { data: t } = await sb.from("files").select("id,name,path,mime,category,fields,deadline_days").eq("id", templateId).eq("kind", "template").maybeSingle();
  if (!t || !["notice", "tos"].includes(t.category) || t.mime !== "application/pdf") fail("gone"); // TOS: hidden from non-Admins by RLS
  const { data: p } = await sb.from("participants").select("id,full_name,uid,tent_id,tents(code,site_code)").eq("id", pid).maybeSingle();
  if (!p) fail("client");
  const tent = (Array.isArray(p!.tents) ? p!.tents[0] : p!.tents) as { code: string; site_code: string } | null;
  const { data: site } = tent ? await sb.from("sites").select("name").eq("code", tent.site_code).maybeSingle() : { data: null };
  const today = shelterNow().day;
  const served = isDay(fd.get("served")) ? String(fd.get("served")) : today;
  const dueIn = String(fd.get("due") ?? "");
  const due = isDay(dueIn) ? dueIn : t!.deadline_days != null ? addDays(served, t!.deadline_days) : null;
  const typed = (key: string) => String(fd.get(`v:${key}`) ?? "").trim().slice(0, 1000);
  const value = (f: NoticeField): string => {
    switch (f.k) {
      case "name": return p!.full_name; case "tent": return tent?.code ?? ""; case "uid": return p!.uid ?? "";
      case "site": return site?.name ?? ""; case "date": return usDate(served); case "due": return due ? usDate(due) : "";
      case "staff": return me.staffName ?? me.full_name ?? ""; case "reason": return typed("reason");
      case "text": return typed(`text:${f.label}`);
    }
  };

  const { data: blob } = await sb.storage.from("ops-files").download(t!.path);
  if (!blob) fail("file");
  let bytes: Uint8Array;
  try {
    const pdf = await PDFDocument.load(await blob!.arrayBuffer(), { ignoreEncryption: true });
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const pages = pdf.getPages();
    for (const f of cleanFields(t!.fields)) {
      const page = pages[f.page];
      const v = pdfSafe(value(f));
      if (!page || !v) continue;
      page.drawText(v, { x: f.x, y: f.y, size: f.size, font, ...(f.w ? { maxWidth: f.w, lineHeight: f.size * 1.25 } : {}) });
    }
    bytes = await pdf.save();
  } catch { fail("file"); }

  const tos = t!.category === "tos";
  const path = `${tos ? "tos" : "client"}/${crypto.randomUUID()}.pdf`;
  const { error: up } = await sb.storage.from("ops-files").upload(path, new Blob([new Uint8Array(bytes!)], { type: "application/pdf" }), { contentType: "application/pdf", upsert: false });
  if (up) fail("save");
  const title = t!.name.replace(/\.pdf$/i, "").slice(0, 120);
  const { data: copy, error: fe } = await sb.from("files").insert({
    kind: "client", category: tos ? "tos" : "notice", participant_id: pid, name: `${title} (served ${usDate(served)}).pdf`.slice(0, 160),
    path, mime: "application/pdf", size: bytes!.byteLength, uploaded_by: me.id,
  }).select("id").single();
  if (fe || !copy) { await sb.storage.from("ops-files").remove([path]); fail("save"); }
  const { data: serve } = await sb.from("notice_serves").insert({
    template_id: t!.id, file_id: copy!.id, participant_id: pid, category: tos ? "tos" : "notice", title, served_on: served, due_on: due, served_by: me.id,
  }).select("id").single();
  await sb.from("access_log").insert({ action: "notice", what: `served ${serve?.id ?? copy!.id}` });
  revalidatePath("/ops", "layout");
  redirect(`/ops/files/${copy!.id}?for=print`);
}

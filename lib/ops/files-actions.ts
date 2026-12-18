"use server";
import { revalidatePath } from "next/cache";
import { canHandoff, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

// Uploads (owner, 2026-12-16): blank form templates (Forms) and signed/filled forms on a client.
// Files go straight from the phone to the private "ops-files" bucket under a random id; the real
// name stays in public.files. Downloads go through /ops/files/[id] (signed, logged).

const MAX_BYTES = 10 * 1024 * 1024;
const TYPES: Record<string, string> = {
  "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic", "image/heif": "heif", "image/webp": "webp",
  "application/msword": "doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};
const UUID = /^[0-9a-f-]{36}$/;
type Kind = "template" | "client";
// Template groups (owner, 2026-12-17): form, notice (any staff print), tos (Admin only, stored under tos/), other.
export type Category = "form" | "notice" | "tos" | "other";
const CATS: Category[] = ["form", "notice", "tos", "other"];
const cat = (v: unknown): Category => (CATS.includes(v as Category) ? (v as Category) : "form");
const prefix = (kind: Kind, c: Category) => (c === "tos" ? "tos" : kind);

export async function startUpload(kind: Kind, pid: string | null, size: number, mime: string, category: Category = "form"): Promise<{ ok: boolean; msg?: string; path?: string; url?: string }> {
  const me = await requireUser();
  const c = kind === "template" ? cat(category) : "form";
  if (c === "tos" && me.role !== "admin") return { ok: false, msg: "Only an Admin can upload TOS notices." };
  if (kind !== "template" && kind !== "client") return { ok: false, msg: "Can't upload here." };
  if (kind === "client" && !(pid && UUID.test(pid))) return { ok: false, msg: "Pick a client first." };
  const ext = TYPES[mime];
  if (!ext) return { ok: false, msg: "Use a PDF, Word file or photo." };
  if (!(size > 0 && size <= MAX_BYTES)) return { ok: false, msg: "Files can be up to 10 MB." };
  const path = `${prefix(kind, c)}/${crypto.randomUUID()}.${ext}`;
  const { data, error } = await (await supabase()).storage.from("ops-files").createSignedUploadUrl(path);
  if (error || !data) return { ok: false, msg: "Couldn't start the upload. Try again." };
  return { ok: true, path, url: data.signedUrl };
}

export async function finishUpload(kind: Kind, pid: string | null, path: string, name: string, size: number, mime: string, replaceId: string | null = null, category: Category = "form"): Promise<{ ok: boolean; msg?: string }> {
  const me = await requireUser();
  const c = kind === "template" ? cat(category) : "form";
  if (replaceId && (kind !== "template" || !UUID.test(replaceId) || !canHandoff(me))) return { ok: false, msg: "Only a Lead or Admin can replace a form." };
  const folder = prefix(kind, c);
  if (!new RegExp(`^${folder}/[0-9a-f-]{36}\\.[a-z0-9]{1,5}$`).test(path) || !TYPES[mime]) return { ok: false, msg: "Upload failed." };
  const sb = await supabase();
  const file = path.split("/")[1];
  const { data: found } = await sb.storage.from("ops-files").list(folder, { search: file, limit: 1 });
  if (!found?.length) return { ok: false, msg: "The file didn't arrive. Try again." };
  const clean = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").trim().slice(0, 160) || "File";
  if (replaceId) {
    // Replace a blank form: same entry and name (extension follows the new file); the old file is removed.
    const { data: prev } = await sb.from("files").select("path,name").eq("id", replaceId).eq("kind", "template").eq("category", c).maybeSingle();
    const newName = prev ? `${prev.name.replace(/\.[a-z0-9]{1,5}$/i, "")}.${TYPES[mime]}` : "";
    const { data: upd, error } = prev
      ? await sb.from("files").update({ path, mime, size, name: newName, uploaded_by: me.id }).eq("id", replaceId).select("id")
      : { data: null, error: true };
    if (error || !upd?.length) { await sb.storage.from("ops-files").remove([path]); return { ok: false, msg: "Couldn't replace the form. Try again." }; }
    await sb.storage.from("ops-files").remove([prev!.path]);
    revalidatePath("/ops", "layout");
    return { ok: true };
  }
  const { error } = await sb.from("files").insert({ kind, category: kind === "client" ? "signed" : c, participant_id: kind === "client" ? pid : null, name: clean, path, mime, size, uploaded_by: me.id });
  if (error) { await sb.storage.from("ops-files").remove([path]); return { ok: false, msg: "Couldn't save the file. Try again." }; }
  revalidatePath("/ops", "layout");
  return { ok: true };
}

export async function deleteFile(id: string) {
  const me = await requireUser();
  if (!UUID.test(id)) return;
  const sb = await supabase();
  const { data: f } = await sb.from("files").select("path,uploaded_by").eq("id", id).maybeSingle();
  if (!f || (!canHandoff(me) && f.uploaded_by !== me.id)) return;
  const { error } = await sb.from("files").delete().eq("id", id);
  if (!error) await sb.storage.from("ops-files").remove([f.path]);
  revalidatePath("/ops", "layout");
}

/** Lead/Admin: rename a blank form. Keeps the file's extension if the new name leaves it off. */
export async function renameFile(id: string, fd: FormData) {
  const me = await requireUser();
  if (!UUID.test(id) || !canHandoff(me)) return;
  const sb = await supabase();
  const { data: f } = await sb.from("files").select("name").eq("id", id).eq("kind", "template").maybeSingle();
  if (!f) return;
  let name = String(fd.get("name") ?? "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").trim().slice(0, 160);
  if (!name) return;
  const ext = f.name.match(/\.[a-z0-9]{1,5}$/i)?.[0];
  if (ext && !/\.[a-z0-9]{1,5}$/i.test(name)) name += ext;
  await sb.from("files").update({ name }).eq("id", id);
  revalidatePath("/ops", "layout");
}

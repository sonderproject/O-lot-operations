"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canHandoff, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { ROUNDS_ON } from "@/lib/ops/features";

// Site rounds and laundry log (owner, 2026-12-18). Everyone signed in logs rounds and laundry.
// Lead/Admin remove any entry; staff remove their own rounds. Every change is in the activity log.

const UUID = /^[0-9a-f-]{36}$/i;
const PHOTO: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic", "image/heif": "heif", "image/webp": "webp" };
const MAX = 10 * 1024 * 1024;
const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const done = () => { revalidatePath("/ops", "layout"); };

/** Step 1 of a round photo: a signed link the phone uploads the photo to (private bucket). */
export async function startRoundPhoto(size: number, mime: string): Promise<{ ok: boolean; msg?: string; path?: string; url?: string }> {
  await requireUser();
  if (!ROUNDS_ON) return { ok: false, msg: "Rounds are switched off." };
  const ext = PHOTO[mime];
  if (!ext) return { ok: false, msg: "Use a photo (JPG, PNG or HEIC)." };
  if (!(size > 0 && size <= MAX)) return { ok: false, msg: "Photos can be up to 10 MB." };
  const path = `rounds/${crypto.randomUUID()}.${ext}`;
  const { data, error } = await (await supabase()).storage.from("ops-files").createSignedUploadUrl(path);
  if (error || !data) return { ok: false, msg: "Couldn't start the photo upload. Try again." };
  return { ok: true, path, url: data.signedUrl };
}

/** Step 2: save the round. A photo path is only kept if the photo really arrived. */
export async function saveRound(site: string, status: string, note: string, photo: string | null): Promise<{ ok: boolean; msg?: string }> {
  const me = await requireUser();
  if (!ROUNDS_ON) return { ok: false, msg: "Rounds are switched off." };
  if (status !== "clear" && status !== "issue") return { ok: false, msg: "Pick All clear or Something to report." };
  const n = clip(note, 500);
  if (status === "issue" && !n) return { ok: false, msg: "Say what you found." };
  const sb = await supabase();
  const { data: s } = await sb.from("sites").select("code").eq("code", site).eq("active", true).maybeSingle();
  if (!s) return { ok: false, msg: "Pick a site." };
  let path: string | null = null;
  if (photo) {
    if (!/^rounds\/[0-9a-f-]{36}\.(jpg|png|heic|heif|webp)$/.test(photo)) return { ok: false, msg: "Photo upload failed. Try again." };
    const { data: found } = await sb.storage.from("ops-files").list("rounds", { search: photo.split("/")[1], limit: 1 });
    if (!found?.length) return { ok: false, msg: "The photo didn't arrive. Try again." };
    path = photo;
  }
  const { error } = await sb.from("site_rounds").insert({ site_code: s.code, status, note: n, photo_path: path, done_by: me.id });
  if (error) { if (path) await sb.storage.from("ops-files").remove([path]); return { ok: false, msg: "Couldn't save the round. Try again." }; }
  done();
  return { ok: true };
}

export async function removeRound(id: string) {
  const me = await requireUser();
  if (!UUID.test(id)) return;
  const sb = await supabase();
  const { data: r } = await sb.from("site_rounds").select("photo_path,done_by").eq("id", id).maybeSingle();
  if (!r || (!canHandoff(me) && r.done_by !== me.id)) return;
  const { error } = await sb.from("site_rounds").delete().eq("id", id);
  if (!error && r.photo_path) await sb.storage.from("ops-files").remove([r.photo_path]);
  done();
}

/** Laundry drop-off: client from the roster (name, UID and bed copied as they are today). */
export async function addLaundry(fd: FormData): Promise<void> {
  const me = await requireUser();
  const sb = await supabase();
  const pid = clip(fd.get("pid"), 40);
  let name = clip(fd.get("client_name"), 120), uid = clip(fd.get("uid"), 40), tent = "";
  if (UUID.test(pid)) {
    const { data: p } = await sb.from("participants").select("full_name,uid,tent_id").eq("id", pid).maybeSingle();
    if (p) {
      name = p.full_name; uid = p.uid ?? "";
      if (p.tent_id) { const { data: t } = await sb.from("tents").select("code").eq("id", p.tent_id).maybeSingle(); tent = t?.code ?? ""; }
    }
  }
  if (!name) return;
  const items = Math.floor(Number(fd.get("items")));
  await sb.from("laundry").insert({
    participant_id: UUID.test(pid) ? pid : null, client_name: name, uid, tent_code: tent,
    items: items >= 1 && items <= 50 ? items : null, note: clip(fd.get("note"), 300), dropped_by: me.id,
  });
  done();
  redirect(`/ops/laundry?ok=${Date.now()}`);
}

/** Move a bag along: dropped off → washed → handed out (and back, if tapped by mistake). */
export async function setLaundry(id: string, status: "dropped" | "washed" | "returned"): Promise<void> {
  const me = await requireUser();
  if (!UUID.test(id) || !["dropped", "washed", "returned"].includes(status)) return;
  const now = new Date().toISOString();
  const patch =
    status === "washed" ? { status, washed_at: now, washed_by: me.id, returned_at: null, returned_by: null }
      : status === "returned" ? { status, returned_at: now, returned_by: me.id }
        : { status, washed_at: null, washed_by: null, returned_at: null, returned_by: null };
  await (await supabase()).from("laundry").update(patch).eq("id", id);
  done();
}

export async function removeLaundry(id: string): Promise<void> {
  const me = await requireUser();
  if (!UUID.test(id) || !canHandoff(me)) return;
  await (await supabase()).from("laundry").delete().eq("id", id);
  done();
}

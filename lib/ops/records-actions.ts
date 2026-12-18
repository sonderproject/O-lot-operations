"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { canHandoff, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { KIND, isKind, readRecordForm } from "@/lib/ops/records";

// Tracker entries (owner, 2026-12-16): everyone signed in adds and edits; exits and suspensions are
// Lead/Admin; removing is Lead/Admin. Row-level security enforces the same. URLs carry ids only.

const s = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
const UUID = /^[0-9a-f-]{36}$/;
function go(to: string): never { revalidatePath("/ops", "layout"); redirect(to); }

async function snapshot(fd: FormData) {
  const sb = await supabase();
  const pid = s(fd, "pid", 40);
  if (UUID.test(pid)) {
    const { data: p } = await sb.from("participants").select("id,full_name,uid,tent_id").eq("id", pid).maybeSingle();
    if (p) {
      const { data: t } = p.tent_id ? await sb.from("tents").select("code").eq("id", p.tent_id).maybeSingle() : { data: null };
      return { participant_id: p.id, client_name: p.full_name, uid: p.uid, tent: t?.code ?? "" };
    }
  }
  return { participant_id: null, client_name: s(fd, "client_name", 160), uid: s(fd, "uid", 60), tent: s(fd, "tent", 20).toUpperCase() };
}

export async function addRecord(fd: FormData) {
  const me = await requireUser();
  const kind = s(fd, "kind");
  if (!isKind(kind)) go("/ops/records?err=save");
  if (KIND[kind].adminOnly && me.role !== "admin") go(`/ops/records?k=${kind}&err=admin`);
  const who = await snapshot(fd);
  if (!who.client_name) go(`/ops/records?k=${kind}&err=name`);
  const body = readRecordForm(kind, (k) => String(fd.get(k) ?? ""));
  const { data, error } = await (await supabase()).from("records")
    .insert({ kind, ...who, ...body, created_by: me.id, updated_by: me.id }).select("id").single();
  if (error || !data) go(`/ops/records?k=${kind}&err=save`);
  go(`/ops/records/${data.id}?ok=added`);
}

export async function saveRecord(id: string, fd: FormData) {
  const me = await requireUser();
  const sb = await supabase();
  const { data: r } = await sb.from("records").select("kind,participant_id").eq("id", id).maybeSingle();
  if (!r || !isKind(r.kind)) go("/ops/records?err=save");
  if (KIND[r.kind].adminOnly && me.role !== "admin") go(`/ops/records/${id}?err=admin`);
  const body = readRecordForm(r.kind, (k) => String(fd.get(k) ?? ""));
  const who = r.participant_id ? {} : { client_name: s(fd, "client_name", 160), uid: s(fd, "uid", 60), tent: s(fd, "tent", 20).toUpperCase() };
  if ("client_name" in who && !who.client_name) go(`/ops/records/${id}?err=name`);
  const { error } = await sb.from("records").update({ ...who, ...body, updated_by: me.id, updated_at: new Date().toISOString() }).eq("id", id);
  go(`/ops/records/${id}?${error ? "err=save" : "ok=saved"}`);
}

export async function deleteRecord(id: string) {
  const me = await requireUser();
  if (!canHandoff(me)) go(`/ops/records/${id}?err=lead`);
  const sb = await supabase();
  const { data: r } = await sb.from("records").select("kind").eq("id", id).maybeSingle();
  const { error } = await sb.from("records").delete().eq("id", id);
  go(error ? `/ops/records/${id}?err=save` : `/ops/records?k=${r?.kind ?? "service"}&ok=removed`);
}

/** Logs that a Clarity note was copied (owner: each copy is tracked). */
export async function logClarity(id: string): Promise<boolean> {
  await requireUser();
  if (!UUID.test(id)) return false;
  const { error } = await (await supabase()).from("access_log").insert({ action: "clarity_note", what: `record ${id}` });
  return !error;
}

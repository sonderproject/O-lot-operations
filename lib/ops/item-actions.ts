"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canHandoff, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

// Service Item Tracker (owner, 2027-01-01). Everyone starts lists and marks who got an item;
// Lead/Admin close lists. The database fills in the client's details and the Services entry.

const UUID = /^[0-9a-f-]{36}$/i;
const done = () => { revalidatePath("/ops", "layout"); };
export type Given = { id: string; qty: number; at: string; by: string };
type Res = { ok: boolean; msg?: string; given?: Given | null };
const FAIL = "Didn't save. Check your signal and tap again.";

/** One list per item: "Sleeping bags, Jackets" makes two. */
export async function startLists(fd: FormData): Promise<void> {
  const me = await requireUser();
  const names = [...new Set(String(fd.get("names") ?? "").split(/[,\n]/).map((n) => n.trim().slice(0, 80)).filter(Boolean))].slice(0, 10);
  if (!names.length) redirect("/ops/items?err=name");
  const { data, error } = await (await supabase()).from("item_lists").insert(names.map((name) => ({ name, created_by: me.id }))).select("id");
  if (error || !data?.length) redirect("/ops/items?err=save");
  done();
  redirect(data.length === 1 ? `/ops/items/${data[0].id}` : "/ops/items?ok=started");
}

export async function giveItem(listId: string, pid: string): Promise<Res> {
  const me = await requireUser();
  if (!UUID.test(listId) || !UUID.test(pid)) return { ok: false, msg: FAIL };
  const sb = await supabase();
  const { data, error } = await sb.from("item_given").insert({ list_id: listId, participant_id: pid }).select("id,qty,given_at").single();
  done();
  if (data) return { ok: true, given: { id: data.id, qty: data.qty, at: data.given_at, by: me.full_name } };
  // Someone else tapped first: show theirs.
  if (error?.code === "23505") {
    const { data: g } = await sb.from("item_given").select("id,qty,given_at,given_by").eq("list_id", listId).eq("participant_id", pid).maybeSingle();
    if (g) {
      const { data: p } = await sb.from("profiles").select("full_name").eq("id", g.given_by ?? "").maybeSingle();
      return { ok: true, msg: "Already marked.", given: { id: g.id, qty: g.qty, at: g.given_at, by: p?.full_name ?? "staff" } };
    }
  }
  return { ok: false, msg: error?.message?.includes("closed") ? "This list is closed." : FAIL };
}

export async function addOne(id: string, qty: number): Promise<Res> {
  await requireUser();
  if (!UUID.test(id) || !(qty >= 1 && qty <= 50)) return { ok: false, msg: FAIL };
  const { error, count } = await (await supabase()).from("item_given").update({ qty }, { count: "exact" }).eq("id", id);
  done();
  return !error && count ? { ok: true } : { ok: false, msg: error?.message?.includes("closed") ? "This list is closed." : FAIL };
}

export async function undoGive(id: string): Promise<Res> {
  await requireUser();
  if (!UUID.test(id)) return { ok: false, msg: FAIL };
  const { error, count } = await (await supabase()).from("item_given").delete({ count: "exact" }).eq("id", id);
  done();
  return !error && count ? { ok: true, given: null } : { ok: false, msg: "Only the person who marked it (within a day) or a Lead or Admin can undo." };
}

/** From the bed page: pick an open list and mark this person. */
export async function giveFromBed(tentId: string, pid: string, fd: FormData): Promise<void> {
  await requireUser();
  const list = String(fd.get("list") ?? "");
  if (!UUID.test(tentId) || !UUID.test(pid) || !UUID.test(list)) return;
  const res = await giveItem(list, pid);
  redirect(`/ops/tents/${tentId}?${res.ok ? "ok=item" : "err=save"}`);
}

export async function setListClosed(id: string, closed: boolean): Promise<void> {
  const me = await requireUser();
  if (!canHandoff(me) || !UUID.test(id)) return;
  await (await supabase()).from("item_lists").update({ closed_at: closed ? new Date().toISOString() : null }).eq("id", id);
  done();
}

export async function removeEmptyList(id: string): Promise<void> {
  await requireUser();
  if (!UUID.test(id)) return;
  const { error, count } = await (await supabase()).from("item_lists").delete({ count: "exact" }).eq("id", id);
  done();
  redirect(error || !count ? `/ops/items/${id}` : "/ops/items");
}

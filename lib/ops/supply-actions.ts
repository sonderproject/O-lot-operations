"use server";
import { revalidatePath } from "next/cache";
import { canHandoff, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

// One tap per item (owner, 2026-12-18): Good to go / Running low / Out. Everyone signed in can set it;
// who and when go in the activity log (audit trigger) and show on the item.
export async function setSupplyStatus(id: string, status: string): Promise<{ ok: boolean }> {
  const me = await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["good", "low", "out"].includes(status)) return { ok: false };
  const now = new Date().toISOString();
  const { error, count } = await (await supabase()).from("supplies")
    .update({ status, status_at: now, updated_by: me.id, updated_at: now, ...(status === "good" ? { ordered_at: null, ordered_by: null } : {}) }, { count: "exact" }).eq("id", id);
  revalidatePath("/ops", "layout");
  return { ok: !error && (count ?? 0) > 0 };
}

/** Lead/Admin: mark a low or out item as ordered (or take that back). Back to Good clears it. */
export async function markOrdered(id: string, ordered: boolean): Promise<void> {
  const me = await requireUser();
  if (!canHandoff(me) || !/^[0-9a-f-]{36}$/i.test(id)) return;
  await (await supabase()).from("supplies")
    .update(ordered ? { ordered_at: new Date().toISOString(), ordered_by: me.id } : { ordered_at: null, ordered_by: null }).eq("id", id);
  revalidatePath("/ops", "layout");
}

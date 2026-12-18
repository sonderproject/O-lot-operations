"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

// One tap per item (owner, 2026-12-18): Good to go / Running low / Out. Everyone signed in can set it;
// who and when go in the activity log (audit trigger) and show on the item.
export async function setSupplyStatus(id: string, status: string): Promise<{ ok: boolean }> {
  const me = await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["good", "low", "out"].includes(status)) return { ok: false };
  const now = new Date().toISOString();
  const { error, count } = await (await supabase()).from("supplies")
    .update({ status, status_at: now, updated_by: me.id, updated_at: now }, { count: "exact" }).eq("id", id);
  revalidatePath("/ops", "layout");
  return { ok: !error && (count ?? 0) > 0 };
}

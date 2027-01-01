"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canHandoff, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

// Towel & washcloth checkout log (owner, 2027-01-01). Everyone signed in checks out and returns;
// Lead/Admin remove an entry. Every change is in the activity log.

const UUID = /^[0-9a-f-]{36}$/i;
const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const done = () => { revalidatePath("/ops", "layout"); };

/** Check out: client from the roster (name, UID and bed copied as they are today). Time is now. */
export async function checkOutTowel(fd: FormData): Promise<void> {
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
  await sb.from("towel_log").insert({ participant_id: UUID.test(pid) ? pid : null, client_name: name, uid, tent_code: tent, out_by: me.id });
  done();
  redirect(`/ops/towels?ok=${Date.now()}`);
}

/** Return (badge goes back), or undo a return tapped by mistake. */
export async function setTowelReturned(id: string, returned: boolean): Promise<void> {
  const me = await requireUser();
  if (!UUID.test(id)) return;
  const patch = returned ? { returned_at: new Date().toISOString(), returned_by: me.id } : { returned_at: null, returned_by: null };
  await (await supabase()).from("towel_log").update(patch).eq("id", id);
  done();
}

export async function removeTowel(id: string): Promise<void> {
  const me = await requireUser();
  if (!UUID.test(id) || !canHandoff(me)) return;
  await (await supabase()).from("towel_log").delete().eq("id", id);
  done();
}

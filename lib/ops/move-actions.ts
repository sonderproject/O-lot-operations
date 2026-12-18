"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

// Move a client to another bed (owner, 2026-12-16: everyone; 2026-12-18: also from the map pop-up).
// Same rules as the bed page: the new bed must be open and its tent not flagged (the database
// trigger checks this too). The move shows on Today, the handoff, Roster, Map and the activity log.
const UUID = /^[0-9a-f-]{36}$/;

export async function moveClient(pid: string, to: string): Promise<{ ok: boolean; err?: string }> {
  await requireUser();
  if (!UUID.test(pid) || !UUID.test(to)) return { ok: false, err: "Pick a bed." };
  const sb = await supabase();
  const { data: t } = await sb.from("tents").select("id,status,needs_cleanout,needs_replacement").eq("id", to).maybeSingle();
  if (!t || t.status !== "open" || t.needs_cleanout || t.needs_replacement) return { ok: false, err: "Pick a bed that's open and whose tent isn't flagged for clean-out or replacement." };
  const { data, error } = await sb.from("participants").update({ tent_id: to }).eq("id", pid).eq("active", true).select("id");
  if (error || !data?.length) return { ok: false, err: "Couldn't move them. Try again." };
  revalidatePath("/ops", "layout");
  return { ok: true };
}

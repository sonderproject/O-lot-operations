import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, shelterNow } from "./time";

/** Handoffs from the last day written by someone else that I haven't acknowledged. */
export async function pendingHandoffs(sb: SupabaseClient, meId: string) {
  const since = addDays(shelterNow().day, -1);
  const [{ data: hs }, { data: acks }] = await Promise.all([
    sb.from("handoffs").select("id,author_id").gte("day", since),
    sb.from("handoff_acks").select("handoff_id").eq("profile_id", meId),
  ]);
  const mine = new Set((acks ?? []).map((a) => a.handoff_id));
  return (hs ?? []).filter((h) => h.author_id !== meId && !mine.has(h.id)).map((h) => h.id as string);
}

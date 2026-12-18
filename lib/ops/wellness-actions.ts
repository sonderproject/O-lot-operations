"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { addDays, isDay, shelterNow } from "@/lib/ops/time";
import { isRound, type CheckStatus } from "@/lib/ops/wellness";

const STATUSES: CheckStatus[] = ["present", "not_present", "locked"];
// Checks can be entered for today, or yesterday's evening round after midnight. Nothing older.
const okDay = (day: string) => { const t = shelterNow().day; return isDay(day) && (day === t || day === addDays(t, -1)); };

/** One tap on the wellness round. Saves in place (no redirect) so the list keeps its scroll position. */
export async function saveCheck(participantId: string, day: string, round: string, status: string): Promise<{ ok: boolean }> {
  const me = await requireUser();
  if (!okDay(day) || !isRound(round) || !STATUSES.includes(status as CheckStatus)) return { ok: false };
  const sb = await supabase();
  const { data: p } = await sb.from("participants").select("tent_id").eq("id", participantId).eq("active", true).maybeSingle();
  if (!p?.tent_id) return { ok: false };
  const { error } = await sb.from("wellness_checks").upsert(
    { participant_id: participantId, tent_id: p.tent_id, day, round, status, checked_by: me.id, checked_at: new Date().toISOString() },
    { onConflict: "participant_id,day,round" },
  );
  revalidatePath("/ops", "layout");
  return { ok: !error };
}

/** Tent note on an existing check: tent condition only, no health details (owner's rule). */
export async function saveCheckNote(participantId: string, day: string, round: string, note: string): Promise<{ ok: boolean }> {
  const me = await requireUser();
  if (!okDay(day) || !isRound(round)) return { ok: false };
  const { error, count } = await (await supabase()).from("wellness_checks")
    .update({ note: String(note ?? "").trim().slice(0, 300), checked_by: me.id }, { count: "exact" })
    .eq("participant_id", participantId).eq("day", day).eq("round", round);
  return { ok: !error && (count ?? 0) > 0 };
}

/**
 * Bulk check and Undo (owner, 2026-12-18): sets many people at once. A status saves (or changes) the
 * check; null takes back a check this person made in the last 15 minutes (Undo).
 */
export async function setChecks(entries: { pid: string; status: string | null }[], day: string, round: string): Promise<{ ok: boolean }> {
  const me = await requireUser();
  const list = (entries ?? []).filter((e) => e && typeof e.pid === "string" && /^[0-9a-f-]{36}$/i.test(e.pid) && (e.status === null || STATUSES.includes(e.status as CheckStatus))).slice(0, 300);
  if (!okDay(day) || !isRound(round) || !list.length) return { ok: false };
  const sb = await supabase();
  const setIds = list.filter((e) => e.status).map((e) => e.pid);
  const clearIds = list.filter((e) => !e.status).map((e) => e.pid);
  let ok = true;
  if (setIds.length) {
    const { data: people } = await sb.from("participants").select("id,tent_id").in("id", setIds).eq("active", true);
    const tent = new Map((people ?? []).filter((p) => p.tent_id).map((p) => [p.id, p.tent_id]));
    const at = new Date().toISOString();
    const rows = list.filter((e) => e.status && tent.has(e.pid)).map((e) => ({ participant_id: e.pid, tent_id: tent.get(e.pid), day, round, status: e.status, checked_by: me.id, checked_at: at }));
    const { error } = await sb.from("wellness_checks").upsert(rows, { onConflict: "participant_id,day,round" });
    ok = !error && rows.length === setIds.length;
  }
  if (clearIds.length) {
    const { error } = await sb.from("wellness_checks").delete().in("participant_id", clearIds).eq("day", day).eq("round", round).eq("checked_by", me.id);
    ok = ok && !error;
  }
  revalidatePath("/ops", "layout");
  return { ok };
}

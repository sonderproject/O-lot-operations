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
 * "Rest of row here" (owner, 2026-12-18: make the morning round as fast as possible): marks every
 * listed person who has no check yet this round as Here, in one save. Never overwrites a check.
 */
export async function saveRestHere(participantIds: string[], day: string, round: string): Promise<{ ok: boolean; saved: string[] }> {
  const me = await requireUser();
  const ids = [...new Set((participantIds ?? []).filter((x) => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 300);
  if (!okDay(day) || !isRound(round) || !ids.length) return { ok: false, saved: [] };
  const sb = await supabase();
  const [{ data: people }, { data: already }] = await Promise.all([
    sb.from("participants").select("id,tent_id").in("id", ids).eq("active", true),
    sb.from("wellness_checks").select("participant_id").in("participant_id", ids).eq("day", day).eq("round", round),
  ]);
  const have = new Set((already ?? []).map((c) => c.participant_id));
  const at = new Date().toISOString();
  const rows = (people ?? []).filter((p) => p.tent_id && !have.has(p.id))
    .map((p) => ({ participant_id: p.id, tent_id: p.tent_id, day, round, status: "present", checked_by: me.id, checked_at: at }));
  if (!rows.length) return { ok: true, saved: [] };
  const { error } = await sb.from("wellness_checks").insert(rows);
  revalidatePath("/ops", "layout");
  return { ok: !error, saved: error ? [] : rows.map((r) => r.participant_id) };
}

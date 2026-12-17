import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "@/lib/ops/time";
import { byTent } from "@/lib/ops/wellness";

export type Tent = { id: string; site_code: string; code: string; status: "open" | "offline"; note: string; animals?: number; needs_cleanout?: boolean; needs_replacement?: boolean };
export type Participant = { id: string; full_name: string; uid: string; tent_id: string | null; reviewed_at: string | null };

/** Tents, the people in them and their missed-check streaks (from the last 3 weeks of checks). */
export async function loadTents(sb: SupabaseClient, today: string, site?: string) {
  let tq = sb.from("tents").select("id,site_code,code,status,note,animals,needs_cleanout,needs_replacement");
  if (site) tq = tq.eq("site_code", site);
  const [{ data: t }, { data: p }, { data: c }] = await Promise.all([
    tq,
    sb.from("participants").select("id,full_name,uid,tent_id,reviewed_at").eq("active", true),
    // Worked out in the database (public.wellness_streaks): one row per person with misses.
    sb.rpc("wellness_streaks", { since: addDays(today, -21) }),
  ]);
  const tents = ((t ?? []) as Tent[]).sort((a, b) => a.site_code.localeCompare(b.site_code) || byTent(a.code, b.code));
  const tentIds = new Set(tents.map((x) => x.id));
  const people = ((p ?? []) as Participant[]).filter((x) => !site || (x.tent_id && tentIds.has(x.tent_id)));
  const inTent = new Map<string, Participant[]>();
  for (const x of people) if (x.tent_id) inTent.set(x.tent_id, [...(inTent.get(x.tent_id) ?? []), x]);
  const streaks = new Map(((c ?? []) as { participant_id: string; streak: number; last_missed_at: string | null }[])
    .map((r) => [r.participant_id, { streak: r.streak, lastMissedAt: r.last_missed_at }]));
  const streak = (id: string) => streaks.get(id) ?? { streak: 0, lastMissedAt: null };
  return { tents, people, inTent, streak };
}

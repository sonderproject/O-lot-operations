import type { Me } from "@/lib/auth";
import type { supabase } from "@/lib/supabase/server";
import { loadBase, loadEvents } from "@/lib/ops/data";
import { rosterFor } from "@/lib/ops/roster";
import { isoWeekday } from "@/lib/ops/time";

type Sb = Awaited<ReturnType<typeof supabase>>;

/** The shifts this person works on a day (from the schedule and coverage). */
export async function myShifts(sb: Sb, me: Me, day: string): Promise<number[]> {
  if (!me.staffId) return [];
  const [{ staff, patterns }, events] = await Promise.all([loadBase(sb), loadEvents(sb, day, day)]);
  return ([1, 2, 3] as const).filter((s) => rosterFor(day, isoWeekday(day), s, staff, patterns, events).working.some((w) => w.staff.id === me.staffId));
}



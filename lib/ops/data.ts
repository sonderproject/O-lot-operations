import type { SupabaseClient } from "@supabase/supabase-js";
import type { CoverageEvent, Pattern, Staff } from "./roster";

export type ShiftType = { code: number; label: string; starts: string; ends: string; min_staff: number };
export type Post = { id: string; name: string; site_code: string | null; shifts: number[]; sort: number; active: boolean };
export type Site = { code: string; name: string; active: boolean };

export async function loadBase(sb: SupabaseClient) {
  const [staff, patterns, shiftTypes] = await Promise.all([
    sb.from("staff").select("id,full_name,active,position,home_shift,profile_id,removed_at").order("full_name"),
    sb.from("staff_patterns").select("staff_id,weekday,shift"),
    sb.from("shift_types").select("code,label,starts,ends,min_staff").order("code"),
  ]);
  return {
    staff: (staff.data ?? []) as Staff[],
    patterns: (patterns.data ?? []) as Pattern[],
    shiftTypes: (shiftTypes.data ?? []) as ShiftType[],
  };
}

export async function loadEvents(sb: SupabaseClient, from: string, to: string): Promise<CoverageEvent[]> {
  const { data } = await sb.from("coverage_events").select("id,day,shift,staff_id,kind,starts,ends,note")
    .gte("day", from).lte("day", to).order("created_at");
  return (data ?? []) as CoverageEvent[];
}

export async function loadPosts(sb: SupabaseClient) {
  const [posts, sites] = await Promise.all([
    sb.from("posts").select("id,name,site_code,shifts,sort,active").order("sort"),
    sb.from("sites").select("code,name,active").order("sort"),
  ]);
  return { posts: (posts.data ?? []) as Post[], sites: (sites.data ?? []) as Site[] };
}

export const minFor = (types: ShiftType[], shift: number) => types.find((t) => t.code === shift)?.min_staff ?? 0;

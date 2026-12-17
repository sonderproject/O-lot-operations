import type { SupabaseClient } from "@supabase/supabase-js";

// Dropdown lists (owner, 2026-12-17). Admin edits them on Team; everyone picks from them.
export const CHOICE_LISTS: { list: string; label: string }[] = [
  { list: "service_item", label: "Services: service requested / provided" },
  { list: "appt_type", label: "CM appointments: appointment type" },
  { list: "housing_program", label: "Housing: program / section" },
  { list: "outside_cm", label: "Housing: outside CM" },
  { list: "treatment_need", label: "Treatment: primary need / resource" },
  { list: "income_source", label: "Income: income source" },
  { list: "benefits", label: "Income: benefits" },
  { list: "exit_reason", label: "Exits: reason for exit" },
  { list: "suspension_time", label: "Exits: suspension time" },
  { list: "suspension_reason", label: "Suspensions: reason" },
  { list: "supply_location", label: "Supplies: where it's kept" },
  { list: "supply_unit", label: "Supplies: unit" },
];
export const isChoiceList = (v: string) => CHOICE_LISTS.some((c) => c.list === v);

export type Choices = Record<string, string[]>;

/** Every list, in its order. */
export async function loadChoices(sb: SupabaseClient): Promise<Choices> {
  const { data } = await sb.from("choices").select("list,value,sort").order("sort").order("value");
  const out: Choices = {};
  for (const r of data ?? []) (out[r.list] ??= []).push(r.value);
  return out;
}

/** Current staff names, for "Assigned to" and the like. */
export async function loadStaffNames(sb: SupabaseClient): Promise<string[]> {
  const { data } = await sb.from("staff").select("full_name").eq("active", true).is("removed_at", null).order("full_name");
  return (data ?? []).map((s) => s.full_name);
}

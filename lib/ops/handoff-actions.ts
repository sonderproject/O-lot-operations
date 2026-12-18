"use server";
import { requireLead } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { loadTents } from "@/lib/ops/tents";
import { SHIFT_LABEL, dayLabel, isDay, shiftNo, timeLabel } from "@/lib/ops/time";
import { assigneeLabel, autoDone, occursOn, type Task } from "@/lib/ops/tasks";
import { shelterNow } from "@/lib/ops/time";
import { buildHandoffText, shiftWindow, type Equipment } from "@/lib/ops/handoff";

export type Typed = { incidents: string; notices: string; equipment: Equipment; equipmentNote: string; notes: string; followUps: string };

/** Pulls the shift's data and returns the handoff text for Teams. Lead/Admin only. */
export async function generateHandoff(day: string, shiftIn: number, typed: Typed): Promise<{ ok: boolean; text?: string }> {
  const me = await requireLead();
  const shift = shiftNo(shiftIn);
  if (!isDay(day) || !shift) return { ok: false };
  const sb = await supabase();
  const [{ data: type }, { data: siteRows }, tentData, { data: checks }, { data: taskRows }, { data: done }, { data: people }, { data: staff }, { data: skips }] = await Promise.all([
    sb.from("shift_types").select("starts,ends").eq("code", shift).maybeSingle(),
    sb.from("sites").select("code,name").order("sort"),
    loadTents(sb, day),
    sb.from("wellness_checks").select("participant_id,round").eq("day", day),
    sb.from("tasks").select("id,title,assign_kind,staff_ids,shift,repeat,weekdays,starts_on,ends_on,active,at,auto_complete").eq("active", true).lte("starts_on", day),
    sb.from("task_done").select("task_id,done_by").eq("day", day),
    sb.from("profiles").select("id,full_name,email"),
    sb.from("staff").select("id,full_name"),
    sb.from("task_skips").select("task_id").eq("day", day),
  ]);
  if (!type) return { ok: false };
  const { from, to } = shiftWindow(day, type.starts, type.ends);
  const { data: changes } = await sb.rpc("handoff_roster_changes", { p_from: from.toISOString(), p_to: to.toISOString() });

  const tentCode = new Map(tentData.tents.map((t) => [t.id, t.code]));
  const who = new Map((people ?? []).map((p) => [p.id, p.full_name || p.email]));
  const staffName = new Map((staff ?? []).map((s) => [s.id, s.full_name]));
  const am = new Set((checks ?? []).filter((c) => c.round === "am").map((c) => c.participant_id));
  const pm = new Set((checks ?? []).filter((c) => c.round === "pm").map((c) => c.participant_id));

  const sites = (siteRows ?? []).map((s) => {
    const tents = tentData.tents.filter((t) => t.site_code === s.code);
    const open = tents.filter((t) => t.status === "open");
    const housed = open.flatMap((t) => tentData.inTent.get(t.id) ?? []);
    return {
      name: s.name, people: housed.length, occupied: open.filter((t) => tentData.inTent.get(t.id)?.length).length,
      vacant: open.filter((t) => !tentData.inTent.get(t.id)?.length).length, offline: tents.length - open.length,
      am: housed.filter((p) => am.has(p.id)).length, pm: housed.filter((p) => pm.has(p.id)).length,
    };
  });
  const missed = tentData.people.filter((p) => p.tent_id).map((p) => ({ tent: tentCode.get(p.tent_id!) ?? "?", name: p.full_name, streak: tentData.streak(p.id).streak }))
    .filter((m) => m.streak >= 2).sort((a, b) => b.streak - a.streak || a.tent.localeCompare(b.tent));

  const rosterChanges = ((changes ?? []) as { action: string; full_name: string; old_tent: string | null; new_tent: string | null; was_active: boolean | null; is_active: boolean | null }[]).flatMap((c) => {
    const o = c.old_tent ? tentCode.get(c.old_tent) ?? "?" : "", n = c.new_tent ? tentCode.get(c.new_tent) ?? "?" : "";
    if (c.action === "insert") return [`Moved in: ${n} ${c.full_name}`];
    if (c.action === "update" && c.was_active && c.is_active === false) return [`Exited: ${c.full_name}${o ? ` (was ${o})` : ""}`];
    if (c.action === "update" && o && n && o !== n) return [`Moved: ${c.full_name} ${o} → ${n}`];
    return [];
  });

  const doneBy = new Map((done ?? []).map((d) => [d.task_id, d.done_by]));
  const skipped = new Set((skips ?? []).map((k) => k.task_id));
  const tasks = ((taskRows ?? []) as Task[]).filter((t) => occursOn(t, day) && !skipped.has(t.id) && (t.shift == null || t.shift === shift));
  const clock = shelterNow();
  const isDone = (t: Task) => doneBy.has(t.id) || autoDone(t, day, clock);
  const assignee = (t: Task) => assigneeLabel(t, staffName, SHIFT_LABEL);

  const text = buildHandoffText({
    title: `${dayLabel(day, { weekday: "short", month: "short", day: "numeric" })} · ${SHIFT_LABEL[shift]} (${timeLabel(type.starts)}–${timeLabel(type.ends)})`,
    from: me.full_name || me.email,
    ...typed, rosterChanges, sites, missed,
    tasksDone: tasks.filter(isDone).map((t) => ({ title: t.title, by: doneBy.has(t.id) ? who.get(doneBy.get(t.id)!) ?? "someone" : "auto" })),
    tasksOpen: tasks.filter((t) => !isDone(t)).map((t) => ({ title: t.title, who: assignee(t) })),
  });
  return { ok: true, text };
}

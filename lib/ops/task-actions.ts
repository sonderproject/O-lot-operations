"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { canHandoff, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { myShifts } from "@/lib/ops/my-shifts";
import { addDays, shelterNow } from "@/lib/ops/time";
import { isMine, type Task } from "@/lib/ops/tasks";

// Checking off a task, from the Tasks board or from Today. Staff: their own and their shift's, today
// (or yesterday's, for the 3rd shift); Lead/Admin: any.
const safeBack = (v: unknown) => (typeof v === "string" && /^\/ops(\/tasks)?(\?day=\d{4}-\d{2}-\d{2})?$/.test(v) ? v : "/ops/tasks");
function back(to: string, hash = "", msg = ""): never {
  revalidatePath("/ops", "layout");
  const q = [msg, hash && `at=${hash}`].filter(Boolean).join("&");
  redirect(q ? `${to}${to.includes("?") ? "&" : "?"}${q}` : to);
}

// One check-off. `want` is what the tap asked for ("on" / "off"), so a repeat tap, or a tap sent
// again later from the phone's queue, never undoes it. Returns "" when saved, else the reason.
async function tick(id: string, day: string, want: unknown): Promise<"" | "notyours" | "day" | "save"> {
  const me = await requireUser();
  const sb = await supabase();
  const { data: done } = await sb.from("task_done").select("done_by").eq("task_id", id).eq("day", day).maybeSingle();
  if (done && want === "on") return "";
  if (!done && want === "off") return "";
  if (done) {
    if (!canHandoff(me) && done.done_by !== me.id) return "notyours";
    const { error } = await sb.from("task_done").delete().eq("task_id", id).eq("day", day);
    return error ? "save" : "";
  }
  if (!canHandoff(me)) {
    const today = shelterNow().day;
    if (day !== today && day !== addDays(today, -1)) return "day";
    const { data: t } = await sb.from("tasks").select("assign_kind,staff_ids,shift").eq("id", id).maybeSingle();
    if (!t || !isMine(t as Task, me.staffId, await myShifts(sb, me, day))) return "notyours";
  }
  const { error } = await sb.from("task_done").insert({ task_id: id, day, done_by: me.id });
  return error ? "save" : "";
}

export async function toggleDone(id: string, day: string, fd: FormData) {
  "use server";
  const to = safeBack(fd.get("back"));
  const row = `${fd.get("row") === "m" ? "m" : "t"}-${id}`;
  const err = await tick(id, day, fd.get("want"));
  back(to, row, err ? `err=${err}` : "");
}

/** Same check-off without a page reload: used by the tick box, and to send ticks saved on the phone with no signal. */
export async function tickTask(id: string, day: string, want: "on" | "off"): Promise<{ ok: boolean; err?: string }> {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(day) || (want !== "on" && want !== "off")) return { ok: false, err: "save" };
  const err = await tick(id, day, want);
  revalidatePath("/ops", "layout");
  return err ? { ok: false, err } : { ok: true };
}


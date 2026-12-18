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

export async function toggleDone(id: string, day: string, fd: FormData) {
  "use server";
  const me = await requireUser();
  const to = safeBack(fd.get("back"));
  const row = `${fd.get("row") === "m" ? "m" : "t"}-${id}`;
  const sb = await supabase();
  const want = fd.get("want"); // "on" / "off": what the tap asked for, so a repeat tap never undoes it
  const { data: done } = await sb.from("task_done").select("done_by").eq("task_id", id).eq("day", day).maybeSingle();
  if (done && want === "on") back(to, row);
  if (!done && want === "off") back(to, row);
  if (done) {
    if (!canHandoff(me) && done.done_by !== me.id) back(to, row, "err=notyours");
    await sb.from("task_done").delete().eq("task_id", id).eq("day", day);
    back(to, row);
  }
  if (!canHandoff(me)) {
    const today = shelterNow().day;
    if (day !== today && day !== addDays(today, -1)) back(to, row, "err=day");
    const { data: t } = await sb.from("tasks").select("assign_kind,staff_ids,shift").eq("id", id).maybeSingle();
    if (!t || !isMine(t as Task, me.staffId, await myShifts(sb, me, day))) back(to, row, "err=notyours");
  }
  const { error } = await sb.from("task_done").insert({ task_id: id, day, done_by: me.id });
  back(to, row, error ? "err=save" : "");
}


import Link from "next/link";
import FilterList from "@/components/ops/FilterList";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { canHandoff, requireLead, requireUser, type Me } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { loadBase, loadEvents } from "@/lib/ops/data";
import { rosterFor } from "@/lib/ops/roster";
import { SHIFT_LABEL, addDays, dayLabel, isDay, isoWeekday, shelterNow, timeLabel } from "@/lib/ops/time";
import ScrollTo from "@/components/ops/ScrollTo";
import TickForm from "@/components/ops/TickForm";
import { toggleDone } from "@/lib/ops/task-actions";
import { myShifts } from "@/lib/ops/my-shifts";
import { REPEAT_LABEL, WEEKDAY_SHORT, assigneeLabel, byShift, isMine, occursOn, taskState, type Task, type TaskState } from "@/lib/ops/tasks";

// Owner's rules (2026-12-16): one shared board everyone sees. Lead/Admin add, assign, change and remove.
// Staff comment on any task and check off tasks assigned to them or to a shift they're working.

type Sb = Awaited<ReturnType<typeof supabase>>;
const text = (fd: FormData, k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
function back(to: string, hash = "", msg = ""): never {
  revalidatePath("/ops", "layout");
  // Server-action redirects drop the #fragment, so the row to scroll back to rides in ?at=.
  const q = [msg, hash && `at=${hash}`].filter(Boolean).join("&");
  redirect(q ? `${to}${to.includes("?") ? "&" : "?"}${q}` : to);
}

/** Read the add/edit form into a task row. Returns null if it doesn't add up. */
function readTask(fd: FormData, day: string) {
  const title = text(fd, "title", 120);
  const who = text(fd, "who", 60);
  const when = Number(fd.get("when")) || null;
  const repeat = fd.get("repeat") === "daily" ? "daily" : fd.get("repeat") === "weekly" ? "weekly" : "none";
  const weekdays = fd.getAll("wd").map(Number).filter((n) => n >= 1 && n <= 7);
  if (!title || (repeat === "weekly" && !weekdays.length)) return null;
  let assign_kind: Task["assign_kind"] = "everyone", staff_ids: string[] = [], shift = when && when >= 1 && when <= 3 ? when : null;
  if (who.startsWith("shift:")) { assign_kind = "shift"; shift = Number(who.slice(6)); if (![1, 2, 3].includes(shift)) return null; }
  else if (who === "people" || fd.getAll("sid").length) {
    staff_ids = [...new Set(fd.getAll("sid").map(String).filter((v) => /^[0-9a-f-]{36}$/.test(v)))].slice(0, 10);
    if (!staff_ids.length) return null;
    assign_kind = "person";
  }
  const at = /^\d{2}:\d{2}$/.test(String(fd.get("at") ?? "")) ? String(fd.get("at")) : null;
  return {
    title, at, details: text(fd, "details", 500), site_code: text(fd, "site", 10) || null, assign_kind, staff_ids, shift,
    repeat, weekdays: repeat === "weekly" ? weekdays : [], starts_on: isDay(fd.get("starts_on")) ? String(fd.get("starts_on")) : day,
  };
}

async function addTask(day: string, fd: FormData) {
  "use server";
  const me = await requireLead();
  const row = readTask(fd, day);
  if (!row) back(`/ops/tasks?day=${day}`, "", "err=form");
  const { data, error } = await (await supabase()).from("tasks").insert({ ...row, auto_complete: row!.repeat === "daily", created_by: me.id }).select("id").maybeSingle();
  back(`/ops/tasks?day=${day}`, data ? `t-${data.id}` : "", error ? "err=save" : "ok=added");
}

async function editTask(id: string, day: string, fd: FormData) {
  "use server";
  await requireLead();
  const row = readTask(fd, day);
  if (!row) back(`/ops/tasks?day=${day}`, `t-${id}`, "err=form");
  const { error } = await (await supabase()).from("tasks").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id);
  back(`/ops/tasks?day=${day}`, `t-${id}`, error ? "err=save" : "ok=saved");
}

async function removeTask(id: string, day: string) {
  "use server";
  await requireLead();
  await (await supabase()).from("tasks").update({ active: false, updated_at: new Date().toISOString() }).eq("id", id);
  back(`/ops/tasks?day=${day}`, "", "ok=removed");
}

/** Lead/Admin: take a repeating task off one day only, or put it back. */
async function skipToday(id: string, day: string, skip: boolean) {
  "use server";
  await requireLead();
  const sb = await supabase();
  if (skip) await sb.from("task_skips").upsert({ task_id: id, day }, { onConflict: "task_id,day" });
  else await sb.from("task_skips").delete().eq("task_id", id).eq("day", day);
  back(`/ops/tasks?day=${day}`, `t-${id}`, skip ? "ok=skipped" : "ok=unskipped");
}

async function addComment(id: string, day: string, fd: FormData) {
  "use server";
  const me = await requireUser();
  const body = text(fd, "body", 500);
  if (!body) back(`/ops/tasks?day=${day}`, `t-${id}`);
  const { error } = await (await supabase()).from("task_comments").insert({ task_id: id, day, author: me.id, body });
  back(`/ops/tasks?day=${day}`, `t-${id}`, `open=${id}${error ? "&err=save" : ""}`);
}

async function deleteComment(cid: string, tid: string, day: string) {
  "use server";
  await requireUser();
  await (await supabase()).from("task_comments").delete().eq("id", cid); // RLS: own comments, or Lead/Admin
  back(`/ops/tasks?day=${day}`, `t-${tid}`, `open=${tid}`);
}

const MSG: Record<string, string> = {
  "err=form": "Give the task a title (and pick days for a weekly task).", "err=save": "Couldn't save. Try again.",
  "err=notyours": "You can check off tasks assigned to you or your shift. Ask a Lead to change others.",
  "err=day": "Tasks can be checked off today only.", "ok=added": "Task added.", "ok=saved": "Saved.", "ok=removed": "Task removed.",
  "ok=skipped": "Skipped for today only. It's back tomorrow.", "ok=unskipped": "Back on today's list.",
};

function TaskFields({ t, day, staff, sites }: { t?: Task; day: string; staff: { id: string; full_name: string }[]; sites: { code: string; name: string }[] }) {
  const who = !t ? "everyone" : t.assign_kind === "person" ? "people" : t.assign_kind === "shift" ? `shift:${t.shift}` : "everyone";
  return (
    <>
      <input className="input" name="title" defaultValue={t?.title} maxLength={120} required placeholder="Task, e.g. Restock the hygiene bin" aria-label="Task" />
      <textarea className="input" name="details" defaultValue={t?.details} maxLength={500} rows={2} placeholder="Details (optional)" aria-label="Details" />
      <label>Assigned to
        <select className="input" name="who" defaultValue={who}>
          <option value="everyone">Everyone</option>
          {([1, 2, 3] as const).map((s) => <option key={s} value={`shift:${s}`}>{SHIFT_LABEL[s]}</option>)}
          <option value="people">Specific people (tick below)</option>
        </select></label>
      <fieldset className="pick" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="muted" style={{ fontSize: ".85rem" }}>People (one or more)</legend>
        <div style={{ maxHeight: 180, overflowY: "auto", display: "flex", flexWrap: "wrap", gap: 8 }}>
          {staff.map((s) => <label key={s.id} className="check"><input type="checkbox" name="sid" value={s.id} defaultChecked={t?.assign_kind === "person" && t.staff_ids.includes(s.id)} /> {s.full_name}</label>)}
        </div>
      </fieldset>
      <label>Time (optional)<input className="input" type="time" name="at" defaultValue={t?.at?.slice(0, 5) ?? ""} /></label>
      <label>When (for a person or everyone)
        <select className="input" name="when" defaultValue={t?.assign_kind !== "shift" && t?.shift ? String(t.shift) : ""}>
          <option value="">Any time</option>
          {([1, 2, 3] as const).map((s) => <option key={s} value={s}>{SHIFT_LABEL[s]}</option>)}
        </select></label>
      <label>Site
        <select className="input" name="site" defaultValue={t?.site_code ?? ""}>
          <option value="">All sites</option>{sites.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
        </select></label>
      <label>Repeats
        <select className="input" name="repeat" defaultValue={t?.repeat ?? "none"}>
          {(["none", "daily", "weekly"] as const).map((r) => <option key={r} value={r}>{REPEAT_LABEL[r]}</option>)}
        </select></label>
      <fieldset className="row" style={{ border: 0, padding: 0, margin: 0, gap: 8, flexWrap: "wrap" }}>
        <legend className="muted" style={{ fontSize: ".85rem" }}>Weekly on</legend>
        {WEEKDAY_SHORT.map((w, i) => <label key={w} className="check"><input type="checkbox" name="wd" value={i + 1} defaultChecked={t?.weekdays.includes(i + 1)} /> {w}</label>)}
      </fieldset>
      <label>Starts<input className="input" type="date" name="starts_on" defaultValue={t?.starts_on ?? day} /></label>
    </>
  );
}

export default async function Tasks({ searchParams }: { searchParams: Promise<{ day?: string; err?: string; ok?: string; open?: string; at?: string; new?: string }> }) {
  const me = await requireUser();
  const lead = canHandoff(me);
  const sp = await searchParams;
  const clock = shelterNow();
  const day = isDay(sp.day) ? sp.day : clock.day;
  const msg = sp.err ? MSG[`err=${sp.err}`] : sp.ok ? MSG[`ok=${sp.ok}`] : null;
  const sb = await supabase();
  const [{ data: taskRows }, { data: doneRows }, { data: comments }, { data: people }, { data: siteRows }, { staff }, mine, { data: skipRows }] = await Promise.all([
    sb.from("tasks").select("id,title,details,site_code,assign_kind,staff_ids,shift,repeat,weekdays,starts_on,ends_on,active,at,auto_complete").eq("active", true).lte("starts_on", day),
    sb.from("task_done").select("task_id,done_by,done_at").eq("day", day),
    sb.from("task_comments").select("id,task_id,author,body,created_at").eq("day", day).order("created_at"),
    sb.from("profiles").select("id,full_name,email"),
    sb.from("sites").select("code,name,active").order("sort"),
    loadBase(sb),
    myShifts(sb, me, day),
    sb.from("task_skips").select("task_id").eq("day", day),
  ]);
  const tasks = ((taskRows ?? []) as Task[]).filter((t) => occursOn(t, day)).sort(byShift);
  const done = new Map((doneRows ?? []).map((d) => [d.task_id, d]));
  const skipped = new Set((skipRows ?? []).map((r) => r.task_id));
  // Colour by state (owner, 2026-12-17): green done (or auto-done once its time passed), orange due now / late, teal coming up.
  const stateOf = (t: Task): TaskState => taskState(t, day, clock, done.has(t.id), skipped.has(t.id));
  const counts = (list: Task[]) => { const on = list.filter((t) => !skipped.has(t.id)); return { done: on.filter((t) => ["done", "auto"].includes(stateOf(t))).length, all: on.length }; };
  const who = new Map((people ?? []).map((p) => [p.id, p.full_name || p.email]));
  const staffName = new Map(staff.map((s) => [s.id, s.full_name]));
  const activeStaff = staff.filter((s) => s.active).sort((a, b) => a.full_name.localeCompare(b.full_name));
  const sites = (siteRows ?? []).filter((s) => s.active);
  const siteName = new Map((siteRows ?? []).map((s) => [s.code, s.name]));
  const isToday = day === clock.day;
  const canCheck = (t: Task) => lead || ((isToday || day === addDays(clock.day, -1)) && isMine(t, me.staffId, mine));
  const assignee = (t: Task) => assigneeLabel(t, staffName, SHIFT_LABEL);
  const time = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" });
  const myTasks = tasks.filter((t) => isMine(t, me.staffId, mine));
  const total = counts(tasks), mineCount = counts(myTasks);
  const groups = [1, 2, 3, null].map((s) => ({ s, list: tasks.filter((t) => (t.shift ?? null) === s) })).filter((g) => g.list.length);
  const here = `/ops/tasks?day=${day}`;
  const stamp = Date.now();

  const Row = ({ t, mineList }: { t: Task; mineList?: boolean }) => {
    const d = done.get(t.id);
    const st = stateOf(t);
    const cs = (comments ?? []).filter((c) => c.task_id === t.id);
    return (
      <div id={`${mineList ? "m" : "t"}-${t.id}`} className={`li task st-${st}${d || st === "auto" ? " done" : ""}`} style={{ scrollMarginTop: 70 }}>
        <div className="row" style={{ alignItems: "flex-start" }}>
          {st === "auto" ? <span className="tick ro on" title="Auto-completed" aria-label="Auto-completed">✓</span>
          : st === "skipped" ? <span className="tick ro" aria-hidden="true">–</span>
          : canCheck(t) ? (
            <TickForm action={toggleDone.bind(null, t.id, day)} done={!!d} title={t.title} back={here} row={mineList ? "m" : "t"} stamp={stamp} />
          ) : <span className={`tick ro${d ? " on" : ""}`} aria-hidden="true">{d ? "✓" : ""}</span>}
          <div className="grow">
            <b className="ttl">{t.at && <span className="muted" style={{ fontWeight: 600 }}>{timeLabel(t.at)} · </span>}{t.title}</b>
            <div className="muted" style={{ fontSize: ".82rem" }}>
              {assignee(t)}{t.site_code && ` · ${siteName.get(t.site_code)}`}{t.repeat !== "none" && ` · ${t.repeat === "weekly" ? t.weekdays.map((w) => WEEKDAY_SHORT[w - 1]).join(", ") : REPEAT_LABEL.daily}`}
              {d && <> · <span className="st-note">Done by {who.get(d.done_by) ?? "someone"}, {time(d.done_at)}</span></>}
              {st === "auto" && <> · <span className="st-note">Auto-completed</span></>}
              {st === "skipped" && <> · <span>Skipped today</span></>}
              {(st === "late" || st === "now") && <> · <span className="st-note">{st === "late" ? "Late" : "Due now"}</span></>}
            </div>
          </div>
          {lead && st === "skipped" && <form action={skipToday.bind(null, t.id, day, false)}><button className="btn small">Put back on today</button></form>}
        </div>
        <details style={{ marginLeft: 40 }} open={!mineList && sp.open === t.id}>
          <summary className="muted" style={{ fontSize: ".85rem" }}>{cs.length ? `${cs.length} comment${cs.length > 1 ? "s" : ""}` : "Comment"}{t.details && " · details"}</summary>
          <div className="stack" style={{ marginTop: 6 }}>
            {t.details && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{t.details}</p>}
            {cs.map((c) => (
              <div key={c.id} className="comment">
                <span className="muted" style={{ fontSize: ".8rem" }}>{who.get(c.author) ?? "Someone"} · {time(c.created_at)}</span>
                <span style={{ whiteSpace: "pre-wrap" }}>{c.body}</span>
                {(lead || c.author === me.id) && <form action={deleteComment.bind(null, c.id, t.id, day)}><button className="chip-x" aria-label="Delete comment">×</button></form>}
              </div>
            ))}
            <form action={addComment.bind(null, t.id, day)} className="row">
              <input className="input grow" name="body" maxLength={500} placeholder="Write a comment" aria-label="Comment" autoComplete="off" />
              <button className="btn small">Post</button>
            </form>
            {lead && t.repeat !== "none" && !d && st !== "skipped" && <form action={skipToday.bind(null, t.id, day, true)}>
              <button className="btn small">Skip today only</button></form>}
            {lead && <details><summary className="muted" style={{ fontSize: ".85rem" }}>Edit task</summary>
              <form action={editTask.bind(null, t.id, day)} className="stack" style={{ marginTop: 6 }}>
                <TaskFields t={t} day={day} staff={activeStaff} sites={sites} />
                <button className="btn small primary">Save</button>
              </form>
              <form action={removeTask.bind(null, t.id, day)} style={{ marginTop: 6 }}>
                <button className="btn small danger">{t.repeat === "none" ? "Remove task" : "Remove task (all days)"}</button>
              </form></details>}
          </div>
        </details>
      </div>
    );
  };

  return (
    <>
      <div>
        <div className="eyebrow">Shared board</div>
        <h1 className="page-title">Tasks</h1>
      </div>
      <div className="switch">
        <Link className="btn small" href={`/ops/tasks?day=${addDays(day, -1)}`} aria-label="Day before"><ChevronLeft size={16} /></Link>
        <div className="grow" style={{ textAlign: "center" }}>
          <b>{dayLabel(day)}</b>{isToday ? <span className="tag ok" style={{ marginLeft: 6 }}>Today</span> : <> · <Link href="/ops/tasks">Today</Link></>}
        </div>
        <Link className="btn small" href={`/ops/tasks?day=${addDays(day, 1)}`} aria-label="Day after"><ChevronRight size={16} /></Link>
      </div>
      {msg && <div className={sp.err ? "err" : "flag"}>{msg}</div>}
      <ScrollTo id={sp.at ?? (sp.new === "1" ? "add" : undefined)} />

      {lead && <details className="card" id="add" open={sp.new === "1"}>
        <summary><b>Add a task</b></summary>
        <form action={addTask.bind(null, day)} className="stack" style={{ marginTop: 8 }}>
          <TaskFields day={day} staff={activeStaff} sites={sites} />
          <button className="btn primary">Add task</button>
        </form>
      </details>}

      {me.staffId && <section className="card list">
        <div className="row"><h2 className="section-title grow">My tasks</h2>
          <span className={`tag${mineCount.all && mineCount.done === mineCount.all ? " ok" : ""}`}>{mineCount.done} of {mineCount.all} done</span></div>
        {myTasks.length ? myTasks.map((t) => <Row key={t.id} t={t} mineList />) : <p className="muted" style={{ margin: 0 }}>Nothing assigned to you{mine.length ? " or your shift" : ""} {isToday ? "today" : "this day"}.</p>}
      </section>}

      <FilterList rows=".li.task" groups=".list > .stack, .list" placeholder="Search tasks, people or shifts" />
      <section className="card list">
        <div className="row"><h2 className="section-title grow">{isToday ? "Today\u2019s tasks" : `Tasks for ${dayLabel(day)}`}</h2><span className={`tag${total.all && total.done === total.all ? " ok" : ""}`}>{total.done} of {total.all} done</span></div>
        {tasks.length === 0 && <p className="muted" style={{ margin: 0 }}>No tasks {isToday ? "today" : "this day"}.{lead ? " Add one above." : ""}</p>}
        {groups.map((g) => (
          <div key={String(g.s)} className="stack" style={{ gap: 0 }}>
            <div className="eyebrow" style={{ paddingTop: 10 }}>{g.s ? SHIFT_LABEL[g.s as 1] : "Any time"}</div>
            {g.list.map((t) => <Row key={t.id} t={t} />)}
          </div>
        ))}
      </section>
      {!lead && <p className="muted" style={{ fontSize: ".85rem" }}>Leads and Admins add and change tasks. You can comment on any task and check off yours.</p>}
    </>
  );
}

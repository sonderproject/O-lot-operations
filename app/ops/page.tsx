import { Fragment } from "react";
import TentSummary from "@/components/ops/TentSummary";
import { tentCounts } from "@/lib/ops/tent-state";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { canHandoff, requireLead, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { loadBase, loadEvents, loadPosts, minFor } from "@/lib/ops/data";
import { KIND_LABEL, rosterFor, shiftStatus } from "@/lib/ops/roster";
import { loadTents } from "@/lib/ops/tents";
import { assigneeLabel, byShift, isMine, occursOn, taskState, type Task, type TaskState } from "@/lib/ops/tasks";
import TickForm from "@/components/ops/TickForm";
import SkyHero from "@/components/ops/SkyHero";
import SectionHead from "@/components/ui/SectionHead";
import Avatar from "@/components/ui/Avatar";
import { BellRing, CalendarDays, FileWarning, History, ListChecks, MapPin, BedDouble, Users } from "lucide-react";
import { toggleDone } from "@/lib/ops/task-actions";
import { resolveNotice } from "@/lib/ops/notice-actions";
import { ROUND_SHORT, currentRound, needsEscalation } from "@/lib/ops/wellness";
import { SHIFT_LABEL, addDays, currentShift, dayLabel, isoWeekday, prevShift, shelterNow, timeLabel } from "@/lib/ops/time";

async function acknowledge(id: string) {
  "use server";
  const me = await requireLead();
  await (await supabase()).from("handoff_acks").insert({ handoff_id: id, profile_id: me.id });
  revalidatePath("/ops", "layout");
}

type Change = { at: string; action: string; full_name: string | null; old_tent: string | null; new_tent: string | null; was_active: boolean | null; is_active: boolean | null; tent: string | null; cleanout: boolean | null; replacement: boolean | null };

export default async function Today({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const me = await requireUser();
  const { denied } = await searchParams;
  const sb = await supabase();
  const clock = shelterNow();
  const now = currentShift(clock.day, clock.minutes);
  const before = prevShift(now.day, now.shift);
  const handoffsOn = canHandoff(me);
  const none = Promise.resolve({ data: [] as { id: string; day: string; shift: number; body: string; follow_ups: string; incidents: string; notices: string; author_id: string; created_at: string; handoff_id?: string }[] });
  const round = currentRound(clock.minutes);
  const taskDay = now.day; // the 3rd shift's tasks belong to the day it started, also after midnight
  const since = me.awaySince ?? null;
  const [{ staff, patterns, shiftTypes }, events, { posts, sites }, assigns, note, handoffs, acks, tentData, roundChecks, taskRows, taskDone, { data: authors }, taskSkips, { data: changes }, { data: notices }, { count: supplyAlerts }] = await Promise.all([
    loadBase(sb),
    loadEvents(sb, now.day, addDays(now.day, 6)),
    loadPosts(sb),
    sb.from("post_assignments").select("post_id,staff_id,note").eq("day", now.day).eq("shift", now.shift),
    sb.from("shift_notes").select("note").eq("day", now.day).eq("shift", now.shift).maybeSingle(),
    handoffsOn ? sb.from("handoffs").select("id,day,shift,body,follow_ups,incidents,notices,author_id,created_at").gte("day", addDays(now.day, -1)).order("created_at", { ascending: false }).limit(4) : none,
    handoffsOn ? sb.from("handoff_acks").select("handoff_id").eq("profile_id", me.id) : Promise.resolve({ data: [] as { handoff_id: string }[] }),
    loadTents(sb, clock.day),
    sb.from("wellness_checks").select("participant_id").eq("day", clock.day).eq("round", round),
    sb.from("tasks").select("id,title,assign_kind,staff_ids,shift,repeat,weekdays,starts_on,ends_on,active,at,auto_complete").eq("active", true).lte("starts_on", taskDay),
    sb.from("task_done").select("task_id").eq("day", taskDay),
    handoffsOn ? sb.from("profiles").select("id,full_name,email") : Promise.resolve({ data: [] as { id: string; full_name: string; email: string }[] }),
    sb.from("task_skips").select("task_id").eq("day", taskDay),
    since ? sb.rpc("changes_since", { p_since: since }) : Promise.resolve({ data: [] as Change[] }),
    // Notice deadlines (declutter etc.; TOS ones only reach Admins, by RLS): open ones due within 3 days or late.
    sb.from("notice_serves").select("id,title,category,due_on,participant_id,participants(full_name,tent_id)").is("resolved_at", null).not("due_on", "is", null).lte("due_on", addDays(clock.day, 3)).order("due_on").limit(20),
    handoffsOn ? sb.from("supplies").select("id", { count: "exact", head: true }).eq("active", true).neq("status", "good").is("ordered_at", null) : Promise.resolve({ count: 0 }),
  ]);
  // Wellness: progress on the current round, 2-miss flags for everyone, 3+ alerts for Lead/Admin.
  const openTent = new Map(tentData.tents.filter((t) => t.status === "open").map((t) => [t.id, t]));
  const housed = tentData.people.filter((p) => p.tent_id && openTent.has(p.tent_id));
  const checkedNow = new Set((roundChecks.data ?? []).map((c) => c.participant_id));
  const flagged = housed.map((p) => ({ p, t: openTent.get(p.tent_id!)!, s: tentData.streak(p.id) })).filter((x) => x.s.streak >= 2)
    .sort((a, b) => b.s.streak - a.s.streak);
  const alerts = flagged.filter((x) => needsEscalation(x.s, x.p.reviewed_at));
  const r = rosterFor(now.day, isoWeekday(now.day), now.shift, staff, patterns, events);
  const min = minFor(shiftTypes, now.shift);
  const status = shiftStatus(r, min);
  const type = shiftTypes.find((t) => t.code === now.shift);
  const name = new Map(staff.map((s) => [s.id, s.full_name]));
  const acked = new Set((acks.data ?? []).map((a) => a.handoff_id));
  const author = new Map((authors ?? []).map((a) => [a.id, a.full_name || a.email]));
  const siteOn = new Map(sites.map((s) => [s.code, s.active]));
  const shownPosts = posts.filter((p) => p.active && p.shifts.includes(now.shift) && (!p.site_code || siteOn.get(p.site_code)));
  const byPost = new Map<string, string[]>();
  for (const a of assigns.data ?? []) byPost.set(a.post_id, [...(byPost.get(a.post_id) ?? []), a.staff_id ? name.get(a.staff_id) ?? "?" : a.note]);

  // My next shifts this week, if my login is linked to the staff list.
  const mine = me.staffId ? Array.from({ length: 7 }, (_, i) => addDays(clock.day, i)).flatMap((d) =>
    ([1, 2, 3] as const).filter((s) => rosterFor(d, isoWeekday(d), s, staff, patterns, events).working.some((w) => w.staff.id === me.staffId)).map((s) => ({ d, s }))) : [];

  // Tasks (owner, 2026-12-17): what's due in the next 2 hours plus anything late, colour coded.
  const myShiftsToday = me.staffId ? ([1, 2, 3] as const).filter((s) => rosterFor(taskDay, isoWeekday(taskDay), s, staff, patterns, events).working.some((w) => w.staff.id === me.staffId)) : [];
  const skipped = new Set((taskSkips.data ?? []).map((k) => k.task_id));
  const todayTasks = ((taskRows.data ?? []) as Task[]).filter((t) => occursOn(t, taskDay) && !skipped.has(t.id)).sort(byShift);
  const doneIds = new Set((taskDone.data ?? []).map((d) => d.task_id));
  const stateOf = (t: Task): TaskState => taskState(t, taskDay, clock, doneIds.has(t.id));
  const isDone = (t: Task) => ["done", "auto"].includes(stateOf(t));
  const myTasks = todayTasks.filter((t) => isMine(t, me.staffId, [...myShiftsToday]));
  const nowTasks = todayTasks.filter((t) => ["late", "now"].includes(stateOf(t)))
    .sort((a, b) => Number(isMine(b, me.staffId, [...myShiftsToday])) - Number(isMine(a, me.staffId, [...myShiftsToday])));
  const canTick = (t: Task) => handoffsOn || isMine(t, me.staffId, [...myShiftsToday]);
  const tentCode = new Map(tentData.tents.map((t) => [t.id, t.code]));
  const stamp = Date.now();
  // Since your last shift: roster changes and new tent flags since this person was last on.
  const news = ((changes ?? []) as Change[]).flatMap((c) => {
    if (c.action === "flag") return [{ at: c.at, cls: "late", text: `Bed ${tentCode.get(c.tent!) ?? "?"}: tent ${c.cleanout ? "needs clean-out" : "needs replacing"}` }];
    if (c.action === "INSERT") return [{ at: c.at, cls: "ok", text: `New intake · ${c.full_name}${c.new_tent ? ` · Bed ${tentCode.get(c.new_tent) ?? "?"}` : ""}` }];
    if (c.action === "UPDATE" && c.was_active && c.is_active === false) return [{ at: c.at, cls: "warn", text: `Exited · ${c.full_name}` }];
    if (c.action === "UPDATE" && c.is_active && c.old_tent !== c.new_tent && c.new_tent) return [{ at: c.at, cls: "soon", text: `Moved · ${c.full_name} · ${c.old_tent ? `${tentCode.get(c.old_tent) ?? "?"} → ` : ""}${tentCode.get(c.new_tent) ?? "?"}` }];
    return [];
  }).reverse();
  const sinceLabel = since ? new Date(since).toLocaleString("en-US", { timeZone: "America/Los_Angeles", weekday: "short", hour: "numeric", minute: "2-digit" }) : "";
  const staffName = new Map(staff.map((s) => [s.id, s.full_name]));
  const hour = Math.floor(clock.minutes / 60);
  const greet = hour < 5 ? "Good night" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = (me.staffName || me.full_name || "").trim().split(/\s+/)[0] ?? "";
  const readyTents = sites.filter((st) => st.active).reduce((n, st) => { const ts = tentData.tents.filter((t) => t.site_code === st.code); return n + tentCounts(ts, (i) => tentData.inTent.get(ts[i].id)?.length ?? 0).ready; }, 0);
  const dueTag = (d: string) => (d < clock.day ? { cls: "urgent", text: "Late" } : d === clock.day ? { cls: "late", text: "Due today" } : { cls: "soon", text: `Due ${dayLabel(d)}` });

  return (
    <>
      <SkyHero minutes={clock.minutes} eyebrow={dayLabel(now.day, { weekday: "long", month: "long", day: "numeric" })}
        title={`${greet}${firstName ? `, ${firstName}` : ""}`}
        sub={<>{SHIFT_LABEL[now.shift]}{type && <> · {timeLabel(type.starts)}–{timeLabel(type.ends)}</>}</>}>
        <Link href="/ops/tents" className="sky-stat"><b>{readyTents}</b><span>beds ready</span></Link>
        <Link href="/ops/tents" className="sky-stat"><b>{housed.length}</b><span>housed</span></Link>
        <Link href="/ops/wellness" className="sky-stat"><b>{housed.filter((p) => checkedNow.has(p.id)).length}<small>/{housed.length}</small></b><span>{ROUND_SHORT[round].toLowerCase()} check</span></Link>
        <Link href="/ops/tasks" className="sky-stat"><b>{nowTasks.length}</b><span>tasks due</span></Link>
      </SkyHero>
      {denied && <div className="err">That page isn&apos;t open to your account.</div>}

      {handoffsOn && (supplyAlerts ?? 0) > 0 && (
        <Link href="/ops/alerts" className="card tone tone-red row" style={{ textDecoration: "none" }}>
          <BellRing size={20} aria-hidden />
          <span className="grow"><b>{supplyAlerts} {supplyAlerts === 1 ? "supply needs" : "supplies need"} ordering</b><br /><span className="muted">Low or out. Open Alerts to mark them ordered.</span></span>
        </Link>
      )}
      {handoffs.data?.filter((h) => h.author_id !== me.id && !acked.has(h.id)).map((h) => (
        <section key={h.id} className="card tone tone-gold">
          <div className="row"><span className="eyebrow grow">Handoff · {dayLabel(h.day)} · {SHIFT_LABEL[h.shift as 1]} · {author.get(h.author_id)}</span></div>
          {h.incidents && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}><b>Incidents:</b> {h.incidents}</p>}
          {h.notices && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}><b>Notices:</b> {h.notices}</p>}
          {h.body && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{h.body}</p>}
          {h.follow_ups && <p className="flag" style={{ margin: 0, whiteSpace: "pre-wrap" }}><b>Follow up:</b> {h.follow_ups}</p>}
          <form action={acknowledge.bind(null, h.id)}><button className="btn primary small">Got it</button></form>
        </section>
      ))}

      <section className="card list tone tone-teal">
        <SectionHead icon={ListChecks} tone="teal" title="Tasks · next 2 hours">
          <span className={`tag ${nowTasks.some((t) => stateOf(t) === "late") ? "late" : nowTasks.length ? "soon" : "ok"}`}>{nowTasks.length ? `${nowTasks.length} to do` : "All caught up"}</span></SectionHead>
        {nowTasks.slice(0, 10).map((t) => {
          const st = stateOf(t);
          return (
            <div key={t.id} id={`m-${t.id}`} className={`li task st-${st}`}>
              <div className="row" style={{ alignItems: "flex-start" }}>
                {canTick(t) ? <TickForm action={toggleDone.bind(null, t.id, taskDay)} taskId={t.id} day={taskDay} done={false} title={t.title} back="/ops" row="m" stamp={stamp} />
                  : <span className="tick ro" aria-hidden="true" />}
                <div className="grow">
                  <b className="ttl">{t.at && <span className="muted" style={{ fontWeight: 600 }}>{timeLabel(t.at)} · </span>}{t.title}</b>
                  <div className="muted" style={{ fontSize: ".82rem" }}>{assigneeLabel(t, staffName, SHIFT_LABEL)} · <span className="st-note">{st === "late" ? "Late" : "Due now"}</span></div>
                </div>
              </div>
            </div>
          );
        })}
        {nowTasks.length > 10 && <p className="muted" style={{ margin: 0 }}>+{nowTasks.length - 10} more on the board.</p>}
        {nowTasks.length === 0 && <p className="muted" style={{ margin: 0 }}>Nothing due in the next 2 hours.</p>}
        <div className="row">
          <Link className="btn small" href="/ops/tasks">See all</Link>
          {me.staffId && <span className={`tag ${myTasks.length && myTasks.every(isDone) ? "ok" : "soon"}`}>My tasks {myTasks.filter(isDone).length} of {myTasks.length}</span>}
          <span className={`tag ${todayTasks.length && todayTasks.every(isDone) ? "ok" : ""}`}>Today&apos;s tasks {todayTasks.filter(isDone).length} of {todayTasks.length}</span>
        </div>
      </section>

      {(notices ?? []).length > 0 && <section className="card list tone tone-red">
        <SectionHead icon={FileWarning} tone="orange" title="Notice deadlines" />
        {(notices ?? []).map((n) => {
          const p = (Array.isArray(n.participants) ? n.participants[0] : n.participants) as { full_name: string; tent_id: string | null } | null;
          const due = dueTag(n.due_on!);
          return (
            <div key={n.id} className="li row">
              <span className="grow"><b>{n.title}</b><br /><span className="muted" style={{ fontSize: ".85rem" }}>{p?.tent_id ? `Bed ${tentCode.get(p.tent_id) ?? "?"} · ` : ""}{p?.full_name ?? "Client"}</span></span>
              <span className={`tag ${due.cls}`}>{due.text}</span>
              <form action={resolveNotice.bind(null, n.id)}><button className="btn small">Done</button></form>
            </div>
          );
        })}
      </section>}

      {since && <section className="card list tone tone-plum">
        <SectionHead icon={History} tone="new" title="Since your last shift"><span className="muted" style={{ fontSize: ".85rem" }}>since {sinceLabel}</span></SectionHead>
        {news.length ? news.slice(0, 12).map((n, i) => (
          <div key={i} className="li row"><span className={`dot ${n.cls}`} aria-hidden="true" /><span className="grow">{n.text}</span></div>
        )) : <p className="muted" style={{ margin: 0 }}>No intakes, moves, exits or new tent flags.</p>}
        {news.length > 12 && <p className="muted" style={{ margin: 0 }}>+{news.length - 12} more. <Link href="/ops/tents">Open the roster</Link></p>}
      </section>}

      <section className="card stack tone tone-forest">
        <SectionHead icon={BedDouble} tone="forest" title="Beds"><Link className="btn primary small" href="/ops/tents/intake">New intake</Link></SectionHead>
        {sites.filter((s) => s.active).map((s) => {
          const ts = tentData.tents.filter((t) => t.site_code === s.code);
          if (!ts.length) return null;
          return <TentSummary key={s.code} site={s.code} name={s.name} c={tentCounts(ts, (i) => tentData.inTent.get(ts[i].id)?.length ?? 0)} />;
        })}
      </section>

      <section className="card tone tone-navy">
        <SectionHead icon={BellRing} tone="orange" title={`Wellness · ${ROUND_SHORT[round]}`}>
          <span className={`tag ${checkedNow.size >= housed.length && housed.length ? "ok" : "warn"}`}>{housed.filter((p) => checkedNow.has(p.id)).length} of {housed.length} checked</span></SectionHead>
        <div className="meter" aria-hidden="true"><i className="present" style={{ width: `${housed.length ? (housed.filter((p) => checkedNow.has(p.id)).length / housed.length) * 100 : 0}%` }} /></div>
        {handoffsOn && alerts.length > 0 && <div className="err">{alerts.length} {alerts.length === 1 ? "person has" : "people have"} missed 3+ checks in a row and need follow-up.</div>}
        {flagged.length > 0 && <ul className="checks">{flagged.slice(0, 12).map(({ p, t, s }) => (
          <li key={p.id}><Link href={`/ops/tents/${t.id}`}>{t.code} · {p.full_name}</Link> <span className={`tag ${s.streak >= 3 ? "urgent" : "warn"}`}>{s.streak} missed</span></li>
        ))}</ul>}
        <div className="row"><Link className="btn primary small" href="/ops/wellness">Start check</Link><Link className="btn small" href="/ops/forms">Print roster</Link></div>
      </section>

      <section className="card tone tone-orange">
        <SectionHead icon={Users} tone="teal" title="On shift">
          <span className={`tag ${status === "gap" ? "warn" : "ok"}`}>{r.working.length} of {min} needed</span></SectionHead>
        {status === "gap" && <div className="err">Short {min - r.working.length}. <Link href={`/ops/coverage?day=${now.day}`}>Arrange coverage</Link></div>}
        <ul className="chips">{r.working.map((w) => (
          <li key={w.staff.id} className={`chip person${w.staff.id === me.staffId ? " me" : ""}`}><Avatar name={w.staff.full_name} size={24} />{w.staff.full_name}{w.cover && <small> {w.cover.starts ? `${timeLabel(w.cover.starts)}–${timeLabel(w.cover.ends)}` : "covering"}</small>}</li>
        ))}</ul>
        {r.away.length > 0 && <p className="muted" style={{ margin: 0 }}>Out: {r.away.map((a) => `${a.staff.full_name} (${KIND_LABEL[a.event.kind]})`).join(", ")}</p>}
      </section>

      <section className="card tone tone-rose">
        <SectionHead icon={MapPin} tone="teal" title="Posts"><Link className="btn small" href="/ops/posts">Open board</Link></SectionHead>
        <div className="dtable">{shownPosts.map((p) => (<Fragment key={p.id}>
          <div className="dn">{p.name}</div>
          <div>{byPost.get(p.id)?.join(", ") || <span className="tag warn">No one</span>}</div>
        </Fragment>))}</div>
        {note.data?.note && <p className="flag" style={{ margin: 0 }}>{note.data.note}</p>}
      </section>

      {me.staffId && <section className="card tone tone-slate">
        <SectionHead icon={CalendarDays} tone="forest" title="My shifts this week" />
        {mine.length ? <ul className="checks">{mine.map((m) => <li key={m.d + m.s}>{dayLabel(m.d)} · {SHIFT_LABEL[m.s]}</li>)}</ul> : <p className="muted">None scheduled.</p>}
      </section>}

      {handoffsOn && <div className="row">
        <Link className="btn primary" href={`/ops/handoff?day=${now.day}&shift=${now.shift}`}>Write handoff</Link>
        <Link className="btn" href={`/ops/handoff`}>Last shift&apos;s notes</Link>
        <span className="muted" style={{ fontSize: ".85rem" }}>Before: {dayLabel(before.day)} {SHIFT_LABEL[before.shift]}</span>
      </div>}
    </>
  );
}

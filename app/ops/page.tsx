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
import { isMine, occursOn, type Task } from "@/lib/ops/tasks";
import { ROUND_SHORT, currentRound, needsEscalation } from "@/lib/ops/wellness";
import { SHIFT_LABEL, addDays, currentShift, dayLabel, isoWeekday, prevShift, shelterNow, timeLabel } from "@/lib/ops/time";

async function acknowledge(id: string) {
  "use server";
  const me = await requireLead();
  await (await supabase()).from("handoff_acks").insert({ handoff_id: id, profile_id: me.id });
  revalidatePath("/ops", "layout");
}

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
  const [{ staff, patterns, shiftTypes }, events, { posts, sites }, assigns, note, handoffs, acks, tentData, roundChecks, taskRows, taskDone, { data: authors }] = await Promise.all([
    loadBase(sb),
    loadEvents(sb, now.day, addDays(now.day, 6)),
    loadPosts(sb),
    sb.from("post_assignments").select("post_id,staff_id,note").eq("day", now.day).eq("shift", now.shift),
    sb.from("shift_notes").select("note").eq("day", now.day).eq("shift", now.shift).maybeSingle(),
    handoffsOn ? sb.from("handoffs").select("id,day,shift,body,follow_ups,incidents,notices,author_id,created_at").gte("day", addDays(now.day, -1)).order("created_at", { ascending: false }).limit(4) : none,
    handoffsOn ? sb.from("handoff_acks").select("handoff_id").eq("profile_id", me.id) : Promise.resolve({ data: [] as { handoff_id: string }[] }),
    loadTents(sb, clock.day),
    sb.from("wellness_checks").select("participant_id").eq("day", clock.day).eq("round", round),
    sb.from("tasks").select("id,title,assign_kind,staff_ids,shift,repeat,weekdays,starts_on,ends_on,active,at").eq("active", true).lte("starts_on", clock.day),
    sb.from("task_done").select("task_id").eq("day", clock.day),
    handoffsOn ? sb.from("profiles").select("id,full_name,email") : Promise.resolve({ data: [] as { id: string; full_name: string; email: string }[] }),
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

  // Tasks: mine today (assigned to me, or to a shift I'm working today).
  const myShiftsToday = me.staffId ? ([1, 2, 3] as const).filter((s) => rosterFor(clock.day, isoWeekday(clock.day), s, staff, patterns, events).working.some((w) => w.staff.id === me.staffId)) : [];
  const todayTasks = ((taskRows.data ?? []) as Task[]).filter((t) => occursOn(t, clock.day));
  const doneIds = new Set((taskDone.data ?? []).map((d) => d.task_id));
  const myTasks = todayTasks.filter((t) => isMine(t, me.staffId, [...myShiftsToday]));

  return (
    <>
      <div>
        <div className="eyebrow">{dayLabel(now.day, { weekday: "long", month: "long", day: "numeric" })}</div>
        <h1 className="page-title">{SHIFT_LABEL[now.shift]}{type && <span className="muted" style={{ fontSize: "1rem" }}> · {timeLabel(type.starts)}–{timeLabel(type.ends)}</span>}</h1>
      </div>
      {denied && <div className="err">That page isn&apos;t open to your account.</div>}

      {handoffs.data?.filter((h) => h.author_id !== me.id && !acked.has(h.id)).map((h) => (
        <section key={h.id} className="card" style={{ borderColor: "var(--warn)" }}>
          <div className="row"><span className="eyebrow grow">Handoff · {dayLabel(h.day)} · {SHIFT_LABEL[h.shift as 1]} · {author.get(h.author_id)}</span></div>
          {h.incidents && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}><b>Incidents:</b> {h.incidents}</p>}
          {h.notices && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}><b>Notices:</b> {h.notices}</p>}
          {h.body && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{h.body}</p>}
          {h.follow_ups && <p className="flag" style={{ margin: 0, whiteSpace: "pre-wrap" }}><b>Follow up:</b> {h.follow_ups}</p>}
          <form action={acknowledge.bind(null, h.id)}><button className="btn primary small">Got it</button></form>
        </section>
      ))}

      <section className="card">
        <div className="row"><h2 className="section-title grow">My tasks</h2>
          <span className={`tag ${myTasks.length && myTasks.every((t) => doneIds.has(t.id)) ? "ok" : ""}`}>{myTasks.filter((t) => doneIds.has(t.id)).length} of {myTasks.length} done</span></div>
        {myTasks.length > 0 && <ul className="checks">{myTasks.map((t) => (
          <li key={t.id}><Link href={`/ops/tasks#m-${t.id}`}>{doneIds.has(t.id) ? "✓ " : ""}{t.title}</Link></li>
        ))}</ul>}
        <div className="row"><Link className="btn small" href="/ops/tasks">Open task board</Link>
          <span className="muted" style={{ fontSize: ".85rem" }}>{todayTasks.filter((t) => doneIds.has(t.id)).length} of {todayTasks.length} done for everyone</span></div>
      </section>

      <section className="card stack">
        <div className="row"><h2 className="section-title grow">Tents</h2><Link className="btn primary small" href="/ops/tents/intake">New intake</Link></div>
        {sites.filter((s) => s.active).map((s) => {
          const ts = tentData.tents.filter((t) => t.site_code === s.code);
          if (!ts.length) return null;
          return <TentSummary key={s.code} site={s.code} name={s.name} c={tentCounts(ts, (i) => tentData.inTent.get(ts[i].id)?.length ?? 0)} />;
        })}
      </section>

      <section className="card">
        <div className="row"><h2 className="section-title grow">Wellness · {ROUND_SHORT[round]}</h2>
          <span className={`tag ${checkedNow.size >= housed.length && housed.length ? "ok" : "warn"}`}>{housed.filter((p) => checkedNow.has(p.id)).length} of {housed.length} checked</span></div>
        {handoffsOn && alerts.length > 0 && <div className="err">{alerts.length} {alerts.length === 1 ? "person has" : "people have"} missed 3+ checks in a row and need follow-up.</div>}
        {flagged.length > 0 && <ul className="checks">{flagged.slice(0, 12).map(({ p, t, s }) => (
          <li key={p.id}><Link href={`/ops/tents/${t.id}`}>{t.code} · {p.full_name}</Link> <span className={`tag ${s.streak >= 3 ? "urgent" : "warn"}`}>{s.streak} missed</span></li>
        ))}</ul>}
        <div className="row"><Link className="btn primary small" href="/ops/wellness">Start check</Link><Link className="btn small" href="/ops/forms">Print roster</Link></div>
      </section>

      <section className="card">
        <div className="row"><h2 className="section-title grow">On shift</h2>
          <span className={`tag ${status === "gap" ? "warn" : "ok"}`}>{r.working.length} of {min} needed</span></div>
        {status === "gap" && <div className="err">Short {min - r.working.length}. <Link href={`/ops/coverage?day=${now.day}`}>Arrange coverage</Link></div>}
        <ul className="chips">{r.working.map((w) => (
          <li key={w.staff.id} className={`chip${w.staff.id === me.staffId ? " me" : ""}`}>{w.staff.full_name}{w.cover && <small> {w.cover.starts ? `${timeLabel(w.cover.starts)}–${timeLabel(w.cover.ends)}` : "covering"}</small>}</li>
        ))}</ul>
        {r.away.length > 0 && <p className="muted" style={{ margin: 0 }}>Out: {r.away.map((a) => `${a.staff.full_name} (${KIND_LABEL[a.event.kind]})`).join(", ")}</p>}
      </section>

      <section className="card">
        <div className="row"><h2 className="section-title grow">Posts</h2><Link className="btn small" href="/ops/posts">Open board</Link></div>
        <div className="dtable">{shownPosts.map((p) => (<Fragment key={p.id}>
          <div className="dn">{p.name}</div>
          <div>{byPost.get(p.id)?.join(", ") || <span className="tag warn">No one</span>}</div>
        </Fragment>))}</div>
        {note.data?.note && <p className="flag" style={{ margin: 0 }}>{note.data.note}</p>}
      </section>

      {me.staffId && <section className="card">
        <h2 className="section-title">My shifts this week</h2>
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

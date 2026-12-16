import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { requireAdmin, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { loadBase, loadEvents, minFor } from "@/lib/ops/data";
import { KINDS, KIND_LABEL, rosterFor, shiftStatus } from "@/lib/ops/roster";
import { SHIFT_LABEL, addDays, dayLabel, isDay, isoWeekday, mondayOf, shelterNow, shiftNo, timeLabel } from "@/lib/ops/time";

const STATUS_LABEL = { gap: "Short-staffed", covered: "Coverage arranged", out: "Someone out, still covered", normal: "Normal" };

async function addEvent(fd: FormData) {
  "use server";
  const me = await requireAdmin();
  const day = String(fd.get("day") ?? "");
  const until = String(fd.get("until") ?? "") || day;
  const shift = shiftNo(fd.get("shift"));
  const staff_id = String(fd.get("staff") ?? "");
  const kind = String(fd.get("kind") ?? "");
  const starts = String(fd.get("starts") ?? "") || null;
  const ends = String(fd.get("ends") ?? "") || null;
  const note = String(fd.get("note") ?? "").trim().slice(0, 500);
  if (!isDay(day) || !isDay(until) || until < day || !shift || !staff_id || !KINDS.includes(kind)) redirect(`/ops/coverage?day=${isDay(day) ? day : ""}&err=1`);
  const sb = await supabase();
  // Several days (PTO): only the days this person is scheduled for that shift.
  const { data: pat } = await sb.from("staff_patterns").select("weekday").eq("staff_id", staff_id).eq("shift", shift);
  const works = new Set((pat ?? []).map((p) => p.weekday));
  const rows = [];
  for (let d = day; d <= until && rows.length < 62; d = addDays(d, 1)) {
    if (until === day || works.has(isoWeekday(d))) rows.push({ day: d, shift, staff_id, kind, starts, ends, note, created_by: me.id });
  }
  if (!rows.length) redirect(`/ops/coverage?day=${day}&err=1`);
  const { error } = await sb.from("coverage_events").insert(rows);
  if (error) redirect(`/ops/coverage?day=${day}&err=1`);
  revalidatePath("/ops", "layout");
  redirect(`/ops/coverage?day=${day}&month=${day.slice(0, 7)}`);
}
async function removeEvent(id: string, day: string) {
  "use server";
  await requireAdmin();
  await (await supabase()).from("coverage_events").delete().eq("id", id);
  revalidatePath("/ops", "layout");
  redirect(`/ops/coverage?day=${day}&month=${day.slice(0, 7)}`);
}

export default async function Coverage({ searchParams }: { searchParams: Promise<{ month?: string; day?: string; err?: string }> }) {
  const me = await requireUser();
  const sp = await searchParams;
  const today = shelterNow().day;
  const picked = isDay(sp.day) ? sp.day : null;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : (picked ?? today).slice(0, 7);
  const first = `${month}-01`;
  const gridStart = mondayOf(first);
  const nextMonth = addDays(`${month}-28`, 4).slice(0, 7);
  const prevMonth = addDays(first, -1).slice(0, 7);
  const cells: string[] = [];
  for (let d = gridStart; d < `${nextMonth}-01` || isoWeekday(d) !== 1; d = addDays(d, 1)) cells.push(d);
  const sb = await supabase();
  const [{ staff, patterns, shiftTypes }, events] = await Promise.all([loadBase(sb), loadEvents(sb, cells[0], cells[cells.length - 1])]);
  const lead = me.role === "admin";
  const status = (d: string, s: number) => shiftStatus(rosterFor(d, isoWeekday(d), s, staff, patterns, events), minFor(shiftTypes, s));
  const monthTitle = new Date(`${first}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const gaps = cells.filter((d) => d >= today && d.startsWith(month)).flatMap((d) => ([1, 2, 3] as const).filter((s) => status(d, s) === "gap").map((s) => ({ d, s })));

  return (
    <>
      <div><div className="eyebrow">Coverage calendar</div><h1 className="page-title">{monthTitle}</h1></div>
      <div className="switch">
        <Link className="btn small" href={`/ops/coverage?month=${prevMonth}`} aria-label="Previous month"><ChevronLeft size={16} /></Link>
        <div className="grow legend">
          <span><i className="dot gap" />Short</span><span><i className="dot covered" />Covered</span><span><i className="dot out" />Out</span>
        </div>
        <Link className="btn small" href={`/ops/coverage?month=${nextMonth}`} aria-label="Next month"><ChevronRight size={16} /></Link>
      </div>
      {sp.err && <div className="err">Pick a person, a shift and what happened.</div>}
      {gaps.length > 0 && <div className="err">Short-staffed coming up: {gaps.slice(0, 8).map((g) => `${dayLabel(g.d)} ${SHIFT_LABEL[g.s]}`).join(", ")}{gaps.length > 8 ? ` and ${gaps.length - 8} more` : ""}.</div>}

      <div className="cal">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => <div key={w} className="cal-h">{w}</div>)}
        {cells.map((d) => (
          <Link key={d} href={`/ops/coverage?month=${month}&day=${d}`} className={`cal-d${d.startsWith(month) ? "" : " dim"}${d === today ? " today" : ""}${d === picked ? " on" : ""}`}>
            <span>{Number(d.slice(8))}</span>
            <span className="bars">{([1, 2, 3] as const).map((s) => <i key={s} className={`bar ${status(d, s)}`} title={`${SHIFT_LABEL[s]}: ${STATUS_LABEL[status(d, s)]}`} />)}</span>
          </Link>
        ))}
      </div>

      {picked && (
        <section className="stack">
          <h2 className="section-title">{dayLabel(picked, { weekday: "long", month: "long", day: "numeric" })}</h2>
          {([1, 2, 3] as const).map((s) => {
            const r = rosterFor(picked, isoWeekday(picked), s, staff, patterns, events);
            const min = minFor(shiftTypes, s);
            const st = shiftStatus(r, min);
            const dayEvents = events.filter((e) => e.day === picked && e.shift === s);
            const name = new Map(staff.map((x) => [x.id, x.full_name]));
            return (
              <div key={s} className={`card shiftbox ${st}`}>
                <div className="row"><b className="grow">{SHIFT_LABEL[s]}</b><span className={`tag ${st === "gap" ? "warn" : "ok"}`}>{r.working.length} of {min}</span></div>
                <div>{r.working.map((w) => <span key={w.staff.id} className="name">{w.staff.full_name}</span>)}</div>
                {dayEvents.length > 0 && <ul className="list" style={{ margin: 0, padding: 0, listStyle: "none" }}>{dayEvents.map((e) => (
                  <li key={e.id} className="row" style={{ padding: "6px 0" }}>
                    <span className={`tag ${e.kind === "cover" ? "ok" : "warn"}`}>{KIND_LABEL[e.kind]}</span>
                    <span className="grow">{name.get(e.staff_id)}{e.starts && ` ${timeLabel(e.starts)}–${timeLabel(e.ends)}`}{e.note && <span className="muted"> · {e.note}</span>}</span>
                    {lead && <form action={removeEvent.bind(null, e.id, picked)}><button className="btn small danger">Remove</button></form>}
                  </li>
                ))}</ul>}
              </div>
            );
          })}

          {lead && (
            <form action={addEvent} className="card">
              <h2 className="section-title">Add a change</h2>
              <input type="hidden" name="day" value={picked} />
              <div className="row">
                <label className="grow">Who<select name="staff" required defaultValue="">
                  <option value="" disabled>Pick a person</option>
                  {staff.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
                </select></label>
                <label className="grow">Shift<select name="shift" defaultValue="1">{([1, 2, 3] as const).map((s) => <option key={s} value={s}>{SHIFT_LABEL[s]}</option>)}</select></label>
              </div>
              <label>What<select name="kind" defaultValue="call_out">{KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></label>
              <div className="row">
                <label className="grow">From (covering only)<input className="input" type="time" name="starts" /></label>
                <label className="grow">To<input className="input" type="time" name="ends" /></label>
              </div>
              <label>Through (for several days of PTO)<input className="input" type="date" name="until" min={picked} /></label>
              <label>Note<input className="input" name="note" maxLength={500} placeholder="Optional, e.g. approved by Alonso" /></label>
              <button className="btn primary">Save</button>
            </form>
          )}
        </section>
      )}
      {!picked && <p className="muted">Tap a day to see who&apos;s working{lead ? " and add call-outs, PTO or coverage" : ""}.</p>}
    </>
  );
}

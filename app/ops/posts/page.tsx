import { revalidatePath } from "next/cache";
import FilterList from "@/components/ops/FilterList";
import { X } from "lucide-react";
import ShiftSwitch from "@/components/ops/ShiftSwitch";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { loadBase, loadEvents, loadPosts } from "@/lib/ops/data";
import { rosterFor } from "@/lib/ops/roster";
import { currentShift, isDay, isoWeekday, shelterNow, shiftNo, type ShiftNo } from "@/lib/ops/time";

function back(day: string, shift: number) { revalidatePath("/ops", "layout"); return `/ops/posts?day=${day}&shift=${shift}`; }

async function assign(day: string, shift: number, postId: string, fd: FormData) {
  "use server";
  const me = await requireUser();
  const staffId = String(fd.get("staff") ?? "") || null;
  const note = String(fd.get("note") ?? "").trim().slice(0, 200);
  if (!staffId && !note) return;
  await (await supabase()).from("post_assignments").insert({ day, shift, post_id: postId, staff_id: staffId, note, created_by: me.id });
  back(day, shift);
}
async function unassign(id: string, day: string, shift: number) {
  "use server";
  await requireUser();
  await (await supabase()).from("post_assignments").delete().eq("id", id);
  back(day, shift);
}
async function saveNote(day: string, shift: number, fd: FormData) {
  "use server";
  const me = await requireUser();
  const note = String(fd.get("note") ?? "").trim().slice(0, 1000);
  const sb = await supabase();
  if (note) await sb.from("shift_notes").upsert({ day, shift, note, updated_by: me.id, updated_at: new Date().toISOString() });
  else await sb.from("shift_notes").delete().eq("day", day).eq("shift", shift);
  back(day, shift);
}

export default async function Posts({ searchParams }: { searchParams: Promise<{ day?: string; shift?: string }> }) {
  const me = await requireUser();
  const sp = await searchParams;
  const clock = shelterNow();
  const now = currentShift(clock.day, clock.minutes);
  const day = isDay(sp.day) ? sp.day : now.day;
  const shift: ShiftNo = shiftNo(sp.shift) ?? (day === now.day ? now.shift : 1);
  const sb = await supabase();
  const [{ staff, patterns }, events, { posts, sites }, { data: rows }, { data: note }] = await Promise.all([
    loadBase(sb), loadEvents(sb, day, day), loadPosts(sb),
    sb.from("post_assignments").select("id,post_id,staff_id,note").eq("day", day).eq("shift", shift).order("created_at"),
    sb.from("shift_notes").select("note").eq("day", day).eq("shift", shift).maybeSingle(),
  ]);
  const lead = true; // everyone signed in can fill posts (owner decision 2026-12-16)
  const roster = rosterFor(day, isoWeekday(day), shift, staff, patterns, events);
  const onShift = new Set(roster.working.map((w) => w.staff.id));
  const name = new Map(staff.map((s) => [s.id, s.full_name]));
  const siteOn = new Map(sites.map((s) => [s.code, s.active]));
  const used = new Set((rows ?? []).map((r) => r.post_id));
  const shown = posts.filter((p) => used.has(p.id) || (p.active && p.shifts.includes(shift) && (!p.site_code || siteOn.get(p.site_code))));
  const offShift = [...new Set((rows ?? []).filter((r) => r.staff_id && !onShift.has(r.staff_id)).map((r) => name.get(r.staff_id!)))];
  const empty = shown.filter((p) => !used.has(p.id)).map((p) => p.name);
  const others = staff.filter((s) => s.active && !onShift.has(s.id));

  return (
    <>
      <div><div className="eyebrow">Daily posts</div><h1 className="page-title">Post board</h1></div>
      <ShiftSwitch base="/ops/posts" day={day} shift={shift} now={now} />
      {empty.length > 0 && <div className="flag">No one on: {empty.join(", ")}.</div>}
      {offShift.length > 0 && <div className="flag">Not on the schedule for this shift: {offShift.join(", ")}. Add their coverage on the Coverage page so the count is right.</div>}

      <FilterList rows="section.card" placeholder="Search posts or staff" />
      {shown.map((p) => {
        const here = (rows ?? []).filter((r) => r.post_id === p.id);
        return (
          <section key={p.id} className="card">
            <h2 className="section-title">{p.name}</h2>
            <ul className="chips">
              {here.length === 0 && <li className="muted">No one yet</li>}
              {here.map((r) => (
                <li key={r.id} className="chip">
                  {r.staff_id ? name.get(r.staff_id) : null}{r.note && <small> {r.note}</small>}
                  {lead && <form action={unassign.bind(null, r.id, day, shift)} style={{ display: "inline" }}>
                    <button className="chip-x" aria-label={`Remove from ${p.name}`}><X size={14} /></button></form>}
                </li>
              ))}
            </ul>
            {lead && (
              <form action={assign.bind(null, day, shift, p.id)} className="row">
                <select name="staff" className="grow" defaultValue="" aria-label={`Add to ${p.name}`}>
                  <option value="">Add someone…</option>
                  <optgroup label="On this shift">{roster.working.map((w) => <option key={w.staff.id} value={w.staff.id}>{w.staff.full_name}</option>)}</optgroup>
                  <optgroup label="Everyone else">{others.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</optgroup>
                </select>
                <input className="input" name="note" placeholder="Note (optional)" style={{ maxWidth: 170 }} maxLength={200} />
                <button className="btn small">Add</button>
              </form>
            )}
          </section>
        );
      })}

      <section className="card">
        <h2 className="section-title">Coverage note</h2>
        {lead ? (
          <form action={saveNote.bind(null, day, shift)} className="stack">
            <textarea name="note" defaultValue={note?.note ?? ""} maxLength={1000} placeholder="Who called out, who's staying late, anything the next shift should know" />
            <button className="btn small" style={{ alignSelf: "flex-start" }}>Save note</button>
          </form>
        ) : <p style={{ margin: 0 }}>{note?.note || <span className="muted">No note.</span>}</p>}
      </section>
    </>
  );
}

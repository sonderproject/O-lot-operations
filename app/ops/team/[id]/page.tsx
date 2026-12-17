import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { POSITION_LABEL, POSITIONS } from "@/lib/ops/labels";
import { SHIFT_LABEL } from "@/lib/ops/time";

const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

async function save(id: string, fd: FormData) {
  "use server";
  await requireAdmin();
  const sb = await supabase();
  const full_name = String(fd.get("name") ?? "").trim();
  if (!full_name) redirect(`/ops/team/${id}?err=name`);
  const position = POSITIONS.includes(String(fd.get("position"))) ? String(fd.get("position")) : "other";
  const { error } = await sb.from("staff").update({ full_name, position, home_shift: Number(fd.get("home")) || null, active: fd.get("active") === "on" }).eq("id", id);
  if (error) redirect(`/ops/team/${id}?err=dupe`);
  const want = WEEK.map((_, i) => ({ weekday: i + 1, shift: Number(fd.get(`d${i + 1}`)) || 0 }));
  await sb.from("staff_patterns").delete().eq("staff_id", id);
  const rows = want.filter((w) => w.shift >= 1 && w.shift <= 3).map((w) => ({ staff_id: id, ...w }));
  if (rows.length) await sb.from("staff_patterns").insert(rows);
  revalidatePath("/ops", "layout");
  redirect(`/ops/team/${id}?saved=1`);
}

async function removeStaff(id: string) {
  "use server";
  await requireAdmin();
  const { error } = await (await supabase()).rpc("admin_remove_person", { p_staff: id, p_profile: null });
  if (error) redirect(`/ops/team/${id}?err=remove`);
  revalidatePath("/ops", "layout");
  redirect("/ops/team?ok=removed");
}

export default async function StaffEdit({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; new?: string; err?: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sb = await supabase();
  const [{ data: s }, { data: pat }] = await Promise.all([
    sb.from("staff").select("id,full_name,position,home_shift,active,profile_id").eq("id", id).is("removed_at", null).maybeSingle(),
    sb.from("staff_patterns").select("weekday,shift").eq("staff_id", id),
  ]);
  if (!s) notFound();
  const on = new Map((pat ?? []).map((p) => [p.weekday, p.shift]));
  return (
    <>
      <div><div className="eyebrow"><Link href="/ops/team">Team</Link></div><h1 className="page-title">{s.full_name}</h1></div>
      {sp.saved && <div className="flag">Saved. The schedule and coverage calendar use this from now on.</div>}
      {sp.new && <div className="flag">Added. Set their weekly schedule below.</div>}
      {sp.err === "name" && <div className="err">Enter a name.</div>}
      {sp.err === "dupe" && <div className="err">Someone else already has that name.</div>}
      {sp.err === "remove" && <div className="err">Couldn&apos;t remove them. Try again.</div>}
      <form action={save.bind(null, s.id)} className="card">
        <label>Name<input className="input" name="name" defaultValue={s.full_name} required /></label>
        <div className="row">
          <label className="grow">Position<select name="position" defaultValue={s.position}>{POSITIONS.map((p) => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}</select></label>
          <label className="grow">Home shift<select name="home" defaultValue={s.home_shift ?? ""}><option value="">None</option>{([1, 2, 3] as const).map((x) => <option key={x} value={x}>{SHIFT_LABEL[x]}</option>)}</select></label>
        </div>
        <label className="check"><input type="checkbox" name="active" defaultChecked={s.active} />Active (shows on the schedule)</label>
        <h2 className="section-title">Weekly schedule</h2>
        <div className="dtable">{WEEK.map((d, i) => (
          <label key={d} style={{ display: "contents" }}>
            <div className="dn">{d}</div>
            <div><select name={`d${i + 1}`} defaultValue={on.get(i + 1) ?? 0}>
              <option value={0}>Off</option>{([1, 2, 3] as const).map((x) => <option key={x} value={x}>{SHIFT_LABEL[x]}</option>)}
            </select></div>
          </label>
        ))}</div>
        <button className="btn primary">Save</button>
      </form>
      <p className="muted">One-off changes (PTO, call-outs, covering a shift) go on the <Link href="/ops/coverage">Coverage</Link> page, not here.</p>
      <details className="card">
        <summary><b>Remove {s.full_name}</b></summary>
        <p className="muted" style={{ fontSize: ".9rem" }}>Takes them off the staff list, the schedule from today on, task assignments and posts from today on{s.profile_id ? ", and their login stops working for good" : ""}. Past shifts, checks, tasks and the activity log keep their name.</p>
        <form action={removeStaff.bind(null, s.id)}><button className="btn danger">Remove {s.full_name}</button></form>
      </details>
    </>
  );
}

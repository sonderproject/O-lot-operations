import Link from "next/link";
import FilterList from "@/components/ops/FilterList";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { CHOICE_LISTS, isChoiceList, loadChoices } from "@/lib/ops/choices";
import { supabase } from "@/lib/supabase/server";
import { loadBase, loadPosts } from "@/lib/ops/data";
import { POSITION_LABEL, POSITIONS } from "@/lib/ops/labels";
import { SHIFT_LABEL, timeLabel } from "@/lib/ops/time";

const done = (q: string) => { revalidatePath("/ops", "layout"); redirect(`/ops/team?${q}`); };

async function addStaff(fd: FormData) {
  "use server";
  await requireAdmin();
  const full_name = String(fd.get("name") ?? "").trim();
  const position = POSITIONS.includes(String(fd.get("position"))) ? String(fd.get("position")) : "shelter_staff";
  const home = Number(fd.get("home")) || null;
  if (!full_name) done("err=name");
  const { data, error } = await (await supabase()).from("staff").insert({ full_name, position, home_shift: home }).select("id").single();
  if (error || !data) done("err=dupe");
  redirect(`/ops/team/${data!.id}?new=1`);
}

async function saveSettings(fd: FormData) {
  "use server";
  await requireAdmin();
  const sb = await supabase();
  for (const s of [1, 2, 3]) {
    const n = Number(fd.get(`min${s}`));
    if (Number.isInteger(n) && n >= 0 && n <= 30) await sb.from("shift_types").update({ min_staff: n }).eq("code", s);
  }
  for (const code of ["S2", "SV"]) await sb.from("sites").update({ active: fd.get(`site_${code}`) === "on" }).eq("code", code);
  done("ok=saved");
}

/** Admin replaces one dropdown list: one choice per line, in the order typed. */
async function saveChoiceList(list: string, fd: FormData) {
  "use server";
  await requireAdmin();
  if (!isChoiceList(list)) done("err=save");
  const sb = await supabase();
  const want = [...new Set(String(fd.get("values") ?? "").split("\n").map((v) => v.trim().slice(0, 200)).filter(Boolean))].slice(0, 300);
  const { data: have } = await sb.from("choices").select("id,value,sort").eq("list", list);
  const gone = (have ?? []).filter((h) => !want.includes(h.value)).map((h) => h.id);
  if (gone.length) await sb.from("choices").delete().in("id", gone);
  const rows = want.map((value, i) => ({ list, value, sort: i + 1 })).filter((r) => { const h = (have ?? []).find((x) => x.value === r.value); return !h || h.sort !== r.sort; });
  if (rows.length) await sb.from("choices").upsert(rows, { onConflict: "list,value" });
  done("ok=saved");
}

const MSG: Record<string, string> = {
  "err=name": "Enter a name.", "err=dupe": "Someone with that name is already on the list.", "err=email": "Enter a valid email.",
  "err=save": "Couldn't save the invite.", "err=remove": "Couldn't remove them. Try again.",
  "ok=removed": "Removed. Their login no longer works; past work still shows their name.", "ok=sent": "Invite emailed.", "ok=saved": "Saved.",
  "ok=join": "Invite saved. Ask them to open /join on their work phone and create their account with that email.",
};

export default async function Team({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const msg = sp.err ? MSG[`err=${sp.err}`] : sp.ok ? MSG[`ok=${sp.ok}`] : null;
  const sb = await supabase();
  const [{ staff: allStaff, patterns, shiftTypes }, { sites }, choices] = await Promise.all([
    loadBase(sb), loadPosts(sb), loadChoices(sb),
  ]);
  const staff = allStaff.filter((s) => !s.removed_at);
  const days = (id: string) => patterns.filter((p) => p.staff_id === id).length;

  return (
    <>
      <div><div className="eyebrow">Admin</div><h1 className="page-title">Team</h1></div>
      {msg && <div className={sp.err ? "err" : "flag"}>{msg}</div>}

      <section className="stack">
        <FilterList rows=".card.list > .li" placeholder="Search staff" />
        <h2 className="section-title">Staff ({staff.filter((s) => s.active).length} active)</h2>
        <div className="card list">{staff.map((s) => (
          <Link key={s.id} href={`/ops/team/${s.id}`} className="li row" style={{ color: "inherit" }}>
            <span className="grow"><b>{s.full_name}</b> {!s.active && <span className="tag">Inactive</span>}<br />
              <span className="muted" style={{ fontSize: ".85rem" }}>{POSITION_LABEL[s.position ?? "other"]} · {s.home_shift ? SHIFT_LABEL[s.home_shift as 1] : "No home shift"} · {days(s.id)} days a week{s.profile_id ? " · has login" : ""}</span></span>
            <span className="muted">Edit</span>
          </Link>
        ))}</div>
        <form action={addStaff} className="card">
          <h3>Add a staff member</h3>
          <label>Name<input className="input" name="name" required /></label>
          <div className="row">
            <label className="grow">Position<select name="position">{POSITIONS.map((p) => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}</select></label>
            <label className="grow">Home shift<select name="home"><option value="">None</option>{([1, 2, 3] as const).map((s) => <option key={s} value={s}>{SHIFT_LABEL[s]}</option>)}</select></label>
          </div>
          <button className="btn primary">Add and set schedule</button>
        </form>
      </section>

      <section className="card row">
        <span className="grow"><b>Logins and invites</b><br /><span className="muted" style={{ fontSize: ".85rem" }}>Invite staff, change roles, sign a phone out, remove a login.</span></span>
        <Link className="btn primary small" href="/ops/admin#accounts">Admin panel</Link>
      </section>

      <form action={saveSettings} className="card">
        <h2 className="section-title">Shifts and sites</h2>
        <p className="muted" style={{ margin: 0 }}>Fewer people than this shows a shift as short-staffed.</p>
        <div className="row">{shiftTypes.map((t) => (
          <label key={t.code} className="grow">{t.label} ({timeLabel(t.starts)}–{timeLabel(t.ends)})<input className="input" type="number" min={0} max={30} name={`min${t.code}`} defaultValue={t.min_staff} /></label>
        ))}</div>
        <div className="row">{sites.map((s) => <label key={s.code} className="check"><input type="checkbox" name={`site_${s.code}`} defaultChecked={s.active} />{s.name} open (shows its posts)</label>)}</div>
        <button className="btn small" style={{ alignSelf: "flex-start" }}>Save</button>
      </form>

      <section className="stack" id="choices">
        <h2 className="section-title">Dropdown choices</h2>
        <p className="muted" style={{ margin: 0 }}>The answers staff pick from on forms. One per line, in the order they should show. Staff can still pick &quot;Other&quot; and type something new. Staff names come from the staff list above.</p>
        <div className="card list">{CHOICE_LISTS.map((c) => (
          <details key={c.list} className="li">
            <summary><b>{c.label}</b> <span className="muted">({(choices[c.list] ?? []).length})</span></summary>
            <form action={saveChoiceList.bind(null, c.list)} className="stack" style={{ marginTop: 8 }}>
              <textarea name="values" rows={Math.min(14, Math.max(4, (choices[c.list] ?? []).length + 1))} defaultValue={(choices[c.list] ?? []).join("\n")} aria-label={c.label} />
              <button className="btn primary small">Save list</button>
            </form>
          </details>
        ))}</div>
      </section>

      <div className="row"><Link className="btn" href="/ops/activity">Activity log</Link><Link className="btn" href="/ops/security">Sign out everywhere</Link><Link className="btn" href="/admin">Public site content</Link></div>
    </>
  );
}

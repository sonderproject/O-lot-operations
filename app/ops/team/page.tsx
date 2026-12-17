import Link from "next/link";
import FilterList from "@/components/ops/FilterList";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ROLE_LABEL, requireAdmin, type Role } from "@/lib/auth";
import { CHOICE_LISTS, isChoiceList, loadChoices } from "@/lib/ops/choices";
import { adminClient, supabase } from "@/lib/supabase/server";
import { loadBase, loadPosts } from "@/lib/ops/data";
import { POSITION_LABEL, POSITIONS } from "@/lib/ops/labels";
import { SHIFT_LABEL, timeLabel } from "@/lib/ops/time";

const ROLES: Role[] = ["staff", "lead", "admin"];
const role = (v: unknown): Role => (ROLES.includes(v as Role) ? (v as Role) : "staff");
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

async function invite(fd: FormData) {
  "use server";
  const me = await requireAdmin();
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const staff_id = String(fd.get("staff") ?? "") || null;
  if (!/^\S+@\S+\.\S+$/.test(email)) done("err=email");
  const sb = await supabase();
  const { error } = await sb.from("invites").upsert({ email, role: role(fd.get("role")), invited_by: me.id, staff_id });
  if (error) done("err=save");
  // Email the invite when the server key is set; otherwise they create their account at /join.
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) done("ok=join");
  try {
    const { error: e } = await adminClient().auth.admin.inviteUserByEmail(email, { redirectTo: `${process.env.APP_URL}/auth/callback?next=/set-password` });
    if (e) throw e;
  } catch { done("ok=join"); }
  done("ok=sent");
}

async function revoke(email: string) {
  "use server";
  await requireAdmin();
  await (await supabase()).from("invites").delete().eq("email", email);
  done("");
}

async function setMember(id: string, fd: FormData) {
  "use server";
  const me = await requireAdmin();
  if (id === me.id) return; // never lock yourself out
  const sb = await supabase();
  await sb.from("profiles").update({ role: role(fd.get("role")), active: fd.get("active") === "on" }).eq("id", id);
  const staffId = String(fd.get("staff") ?? "");
  await sb.from("staff").update({ profile_id: null }).eq("profile_id", id);
  if (staffId) await sb.from("staff").update({ profile_id: id }).eq("id", staffId);
  done("ok=saved");
}

async function removeLogin(id: string) {
  "use server";
  const me = await requireAdmin();
  if (id === me.id || !/^[0-9a-f-]{36}$/.test(id)) done("err=remove");
  const { error } = await (await supabase()).rpc("admin_remove_person", { p_staff: null, p_profile: id });
  done(error ? "err=remove" : "ok=removed");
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
  const me = await requireAdmin();
  const sp = await searchParams;
  const msg = sp.err ? MSG[`err=${sp.err}`] : sp.ok ? MSG[`ok=${sp.ok}`] : null;
  const sb = await supabase();
  const [{ staff: allStaff, patterns, shiftTypes }, { sites }, { data: people }, { data: pending }, choices] = await Promise.all([
    loadBase(sb), loadPosts(sb),
    sb.from("profiles").select("id,email,full_name,role,active").is("removed_at", null).order("created_at"),
    sb.from("invites").select("email,role,staff_id").order("created_at"),
    loadChoices(sb),
  ]);
  const staff = allStaff.filter((s) => !s.removed_at);
  const days = (id: string) => patterns.filter((p) => p.staff_id === id).length;
  const linked = new Map(staff.filter((s) => s.profile_id).map((s) => [s.profile_id!, s]));
  const staffName = new Map(staff.map((s) => [s.id, s.full_name]));
  const free = staff.filter((s) => !s.profile_id && s.active);

  return (
    <>
      <div><div className="eyebrow">Admin</div><h1 className="page-title">Team</h1></div>
      {msg && <div className={sp.err ? "err" : "flag"}>{msg}</div>}

      <section className="stack">
        <FilterList rows=".card.list > .li" placeholder="Search staff or logins" />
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

      <section className="stack">
        <h2 className="section-title">Logins</h2>
        <form action={invite} className="card">
          <h3>Invite someone</h3>
          <label>Work email<input className="input" name="email" type="email" required /></label>
          <div className="row">
            <label className="grow">Role<select name="role" defaultValue="staff">{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></label>
            <label className="grow">Staff member<select name="staff" defaultValue=""><option value="">Not on the staff list</option>{free.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></label>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>Staff: posts, shift notes, supplies, wellness checks, move-ins. Lead: also handoffs, tent moves and exits. Admin: also coverage, who did what, people.</p>
          <button className="btn primary">Invite</button>
        </form>
        {(pending ?? []).length > 0 && <div className="card list">{(pending ?? []).map((p) => (
          <div key={p.email} className="li"><div className="row"><span className="grow">{p.email} <span className="tag">{ROLE_LABEL[p.role as Role]}</span>{p.staff_id && <span className="muted"> · {staffName.get(p.staff_id)}</span>}<br /><span className="muted" style={{ fontSize: ".85rem" }}>Invite waiting</span></span>
            <form action={revoke.bind(null, p.email)}><button className="btn small danger">Cancel</button></form></div></div>))}</div>}
        <div className="card list">{(people ?? []).map((p) => (
          <form key={p.id} action={setMember.bind(null, p.id)} className="li">
            <div><b>{p.full_name || p.email}</b> <span className="muted">{p.email}</span></div>
            {p.id === me.id ? <span className="muted">You · {ROLE_LABEL[p.role as Role]}</span> : (
              <div className="row">
                <select name="role" defaultValue={p.role} style={{ width: "auto" }}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
                <select name="staff" defaultValue={linked.get(p.id)?.id ?? ""} style={{ width: "auto" }}><option value="">No staff link</option>{staff.filter((s) => !s.profile_id || s.profile_id === p.id).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select>
                <label className="check"><input type="checkbox" name="active" defaultChecked={p.active} />Active</label>
                <button className="btn small">Save</button>
                <details style={{ flexBasis: "100%" }}>
                  <summary className="muted" style={{ fontSize: ".85rem" }}>Remove login</summary>
                  <p className="muted" style={{ margin: "6px 0", fontSize: ".85rem" }}>Their login stops working for good and they&apos;re signed out. Past work keeps their name. To take them off the staff list too, remove them from their staff page.</p>
                  <button className="btn small danger" formAction={removeLogin.bind(null, p.id)}>Remove {p.full_name || p.email}&apos;s login</button>
                </details>
              </div>
            )}
          </form>))}</div>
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

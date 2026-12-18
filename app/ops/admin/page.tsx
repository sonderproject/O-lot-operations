import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ROLE_LABEL, requireAdmin, type Role } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import FilterList from "@/components/ops/FilterList";
import Uploader from "@/components/ops/Uploader";
import { FormButtons } from "@/components/ops/FormButtons";
import { InviteForm, InviteLinks } from "@/components/ops/InviteForm";
import { deleteFile, renameFile } from "@/lib/ops/files-actions";
import { saveDocSettings } from "@/lib/ops/notice-actions";
import { CATEGORY_LABEL, cleanFields } from "@/lib/ops/notices";
import { byShift, type Task } from "@/lib/ops/tasks";
import { SHIFT_LABEL, dayLabel, timeLabel } from "@/lib/ops/time";

// Admin control panel (owner, 2026-12-17): documents & notices (TOS Admin only), which tasks complete
// themselves, and accounts (invite, role, sign out a phone, deactivate, remove). Staff schedules,
// shift settings and dropdown lists stay on Team.

const ROLES: Role[] = ["staff", "lead", "admin"];
const role = (v: unknown): Role => (ROLES.includes(v as Role) ? (v as Role) : "staff");
const done = (q: string, at: string): never => { revalidatePath("/ops", "layout"); redirect(`/ops/admin?${q}#${at}`); };
const UUID = /^[0-9a-f-]{36}$/;

async function saveAuto(fd: FormData) {
  "use server";
  await requireAdmin();
  const on = new Set(fd.getAll("auto").map(String).filter((v) => UUID.test(v)));
  const ids = fd.getAll("id").map(String).filter((v) => UUID.test(v));
  const sb = await supabase();
  const { data: rows } = await sb.from("tasks").select("id,auto_complete").in("id", ids);
  for (const r of rows ?? []) if (r.auto_complete !== on.has(r.id)) await sb.from("tasks").update({ auto_complete: on.has(r.id) }).eq("id", r.id);
  done("ok=auto", "tasks");
}

async function setMember(id: string, fd: FormData) {
  "use server";
  const me = await requireAdmin();
  if (id === me.id || !UUID.test(id)) done("err=self", "accounts");
  const sb = await supabase();
  await sb.from("profiles").update({ role: role(fd.get("role")), active: fd.get("active") === "on" }).eq("id", id);
  const staffId = String(fd.get("staff") ?? "");
  await sb.from("staff").update({ profile_id: null }).eq("profile_id", id);
  if (UUID.test(staffId)) await sb.from("staff").update({ profile_id: id }).eq("id", staffId);
  done("ok=saved", "accounts");
}

async function signOutPerson(id: string) {
  "use server";
  const me = await requireAdmin();
  if (id === me.id || !UUID.test(id)) done("err=self", "accounts");
  const { error } = await (await supabase()).rpc("admin_sign_out", { p_profile: id });
  done(error ? "err=signout" : "ok=signout", "accounts");
}

async function removeLogin(id: string) {
  "use server";
  const me = await requireAdmin();
  if (id === me.id || !UUID.test(id)) done("err=self", "accounts");
  const { error } = await (await supabase()).rpc("admin_remove_person", { p_staff: null, p_profile: id });
  done(error ? "err=remove" : "ok=removed", "accounts");
}

async function cancelInvite(email: string) {
  "use server";
  await requireAdmin();
  await (await supabase()).from("invites").delete().eq("email", email);
  done("ok=cancelled", "accounts");
}

const MSG: Record<string, string> = {
  "ok=auto": "Saved. Auto-complete tasks tick green once their time has passed.", "ok=saved": "Saved.", "ok=doc": "Saved.",
  "ok=signout": "Signed out on every device. They sign in again with their password.", "ok=removed": "Login removed. Past work keeps their name.",
  "ok=cancelled": "Invite cancelled. The link no longer works.", "err=self": "You can't change your own account here.",
  "err=signout": "Couldn't sign them out. Try again.", "err=remove": "Couldn't remove the login. Try again.", "err=doc": "Couldn't save the document. Try again.",
};
const ORDER = ["tos", "notice", "form", "other"] as const;

export default async function AdminPanel({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const msg = sp.err ? MSG[`err=${sp.err}`] : sp.ok ? MSG[`ok=${sp.ok}`] : null;
  const sb = await supabase();
  const [{ data: docs }, { data: serves }, { data: taskRows }, { data: people }, { data: staffRows }, { data: invites }, { data: states }, { data: tents }] = await Promise.all([
    sb.from("files").select("id,name,mime,category,fields,deadline_days,created_at").eq("kind", "template").order("name"),
    sb.from("notice_serves").select("id,title,category,served_on,due_on,resolved_at,file_id,served_by,participants(full_name,tent_id)").order("created_at", { ascending: false }).limit(30),
    sb.from("tasks").select("id,title,assign_kind,staff_ids,shift,repeat,weekdays,starts_on,ends_on,active,at,auto_complete").eq("active", true),
    sb.from("profiles").select("id,email,full_name,role,active").is("removed_at", null).order("full_name"),
    sb.from("staff").select("id,full_name,position,profile_id,active,removed_at").is("removed_at", null).order("full_name"),
    sb.from("invites").select("email,role,staff_id,token,created_at").order("created_at"),
    sb.from("account_state").select("profile_id,last_seen_at"),
    sb.from("tents").select("id,code"),
  ]);
  const tentCode = new Map((tents ?? []).map((t) => [t.id, t.code]));
  const who = new Map((people ?? []).map((p) => [p.id, p.full_name || p.email]));
  const staff = staffRows ?? [];
  const staffName = new Map(staff.map((s) => [s.id, s.full_name]));
  const linked = new Map(staff.filter((s) => s.profile_id).map((s) => [s.profile_id!, s]));
  const invited = new Set((invites ?? []).map((i) => i.staff_id).filter(Boolean));
  const noLogin = staff.filter((s) => s.active && !s.profile_id && !invited.has(s.id));
  const seen = new Map((states ?? []).map((s) => [s.profile_id, s.last_seen_at]));
  const tasks = ((taskRows ?? []) as Task[]).sort(byShift);
  const ago = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "never");

  return (
    <>
      <div><div className="eyebrow">Admin</div><h1 className="page-title">Admin panel</h1></div>
      {msg && <div className={sp.err ? "err" : "flag"}>{msg}</div>}
      <nav className="row admin-jump" aria-label="Sections">
        <a className="chip" href="#documents">Documents &amp; notices</a><a className="chip" href="#tasks">Auto-complete tasks</a><a className="chip" href="#accounts">Accounts</a>
        <Link className="chip" href="/ops/team">Staff &amp; schedules</Link><Link className="chip" href="/ops/team#choices">Dropdown choices</Link><Link className="chip" href="/ops/admin/excel">Excel link</Link><Link className="chip" href="/ops/activity">Activity log</Link>
      </nav>

      <section id="documents" className="stack" style={{ scrollMarginTop: 70 }}>
        <h2 className="section-title">Documents &amp; notices</h2>
        <p className="muted" style={{ margin: 0 }}>TOS / exit notices are Admin only: no one else can see, fill or print them. Notices and blank forms are for all staff on Forms. Upload PDFs to fill them in on the app.</p>
        <div className="card row" style={{ flexWrap: "wrap" }}>
          <Uploader kind="template" category="tos" label="Upload a TOS / exit notice" />
          <Uploader kind="template" category="notice" label="Upload a notice (e.g. declutter)" />
          <Uploader kind="template" category="form" label="Upload a blank form" />
          <Uploader kind="template" category="other" label="Upload something else" />
        </div>
        <FilterList target="documents" rows=".doc" groups=".doc-group" placeholder="Search documents" />
        <div id="documents-list" className="stack">
          {ORDER.map((c) => {
            const list = (docs ?? []).filter((d) => d.category === c);
            if (!list.length) return null;
            return (
              <div key={c} className="card list doc-group">
                <div className="row"><h3 className="grow" style={{ margin: 0 }}>{CATEGORY_LABEL[c]}</h3>{c === "tos" && <span className="tag late">Admin only</span>}</div>
                {list.map((d) => {
                  const spots = cleanFields(d.fields).length;
                  const pdf = d.mime === "application/pdf";
                  return (
                    <div key={d.id} className="li doc" data-q={d.name}>
                      <div className="row"><b className="grow">{d.name}</b>
                        {(c === "tos" || c === "notice") && (pdf ? <span className={`tag ${spots ? "ok" : "warn"}`}>{spots ? `${spots} fill-in spots` : "No fill-in spots"}</span> : <span className="tag">Not a PDF: print only</span>)}</div>
                      <div className="row" style={{ gap: 8 }}>
                        {(c === "tos" || c === "notice") && pdf && <Link className="btn small primary" href={`/ops/admin/fields/${d.id}`}>Fill-in spots</Link>}
                        {(c === "tos" || c === "notice") && pdf && spots > 0 && <Link className="btn small" href={`/ops/forms/fill/${d.id}`}>Fill in &amp; print</Link>}
                        <FormButtons id={d.id} name={d.name} mime={d.mime} />
                        <form action={deleteFile.bind(null, d.id)} style={{ marginLeft: "auto" }}><button className="btn small danger">Remove</button></form>
                      </div>
                      <details>
                        <summary className="muted" style={{ fontSize: ".85rem" }}>Change</summary>
                        <div className="stack" style={{ marginTop: 6 }}>
                          <form action={saveDocSettings.bind(null, d.id)} className="grid2">
                            <label>Group<select className="input" name="category" defaultValue={d.category}>{ORDER.map((o) => <option key={o} value={o}>{CATEGORY_LABEL[o]}</option>)}</select></label>
                            <label>Due after (days, optional)<input className="input" type="number" name="deadline" min={0} max={90} defaultValue={d.deadline_days ?? ""} placeholder="e.g. 3" /></label>
                            <button className="btn small primary" style={{ alignSelf: "end" }}>Save</button>
                          </form>
                          <form action={renameFile.bind(null, d.id)} className="row">
                            <input className="input grow" name="name" defaultValue={d.name} maxLength={160} required aria-label="Document name" />
                            <button className="btn small">Rename</button>
                          </form>
                          <Uploader kind="template" category={d.category as "form"} replaceId={d.id} label="Replace with a new file" />
                        </div>
                      </details>
                    </div>
                  );
                })}
              </div>
            );
          })}
          {!(docs ?? []).length && <p className="muted">No documents yet.</p>}
        </div>

        <div className="card list">
          <h3 style={{ margin: 0 }}>Served notices</h3>
          {(serves ?? []).map((n) => {
            const p = (Array.isArray(n.participants) ? n.participants[0] : n.participants) as { full_name: string; tent_id: string | null } | null;
            return (
              <div key={n.id} className="li row">
                <span className="grow"><b>{n.title}</b>{n.category === "tos" && <span className="tag late" style={{ marginLeft: 6 }}>TOS</span>}<br />
                  <span className="muted" style={{ fontSize: ".85rem" }}>{p?.tent_id ? `Bed ${tentCode.get(p.tent_id) ?? "?"} · ` : ""}{p?.full_name ?? "Client"} · served {dayLabel(n.served_on)} by {who.get(n.served_by ?? "") ?? "someone"}{n.due_on ? ` · due ${dayLabel(n.due_on)}` : ""}</span></span>
                <span className={`tag ${n.resolved_at ? "ok" : n.due_on ? "soon" : ""}`}>{n.resolved_at ? "Done" : n.due_on ? "Open" : "Served"}</span>
                {n.file_id && <a className="btn small" href={`/ops/files/${n.file_id}?for=print`} target="_blank" rel="noopener">Copy</a>}
              </div>
            );
          })}
          {!(serves ?? []).length && <p className="muted" style={{ margin: 0 }}>None yet. Each filled notice shows here and on the client&apos;s bed page.</p>}
        </div>
      </section>

      <section id="tasks" className="stack" style={{ scrollMarginTop: 70 }}>
        <h2 className="section-title">Auto-complete tasks</h2>
        <p className="muted" style={{ margin: 0 }}>Ticked tasks check themselves off once their time has passed (no time: at the end of their shift), so staff don&apos;t have to. New daily tasks start ticked.</p>
        <form action={saveAuto} className="card list">
          {[1, 2, 3, null].map((s) => {
            const list = tasks.filter((t) => (t.shift ?? null) === s);
            if (!list.length) return null;
            return (
              <div key={String(s)} className="stack" style={{ gap: 0 }}>
                <div className="eyebrow" style={{ paddingTop: 10 }}>{s ? SHIFT_LABEL[s as 1] : "Any time"}</div>
                {list.map((t) => (
                  <label key={t.id} className="li check" style={{ flexDirection: "row" }}>
                    <input type="hidden" name="id" value={t.id} />
                    <input type="checkbox" name="auto" value={t.id} defaultChecked={!!t.auto_complete} />
                    <span className="grow">{t.at && <span className="muted">{timeLabel(t.at)} · </span>}{t.title} <span className="muted" style={{ fontSize: ".8rem" }}>· {t.repeat === "daily" ? "daily" : t.repeat === "weekly" ? "weekly" : "one time"}</span></span>
                  </label>
                ))}
              </div>
            );
          })}
          <button className="btn primary" style={{ alignSelf: "flex-start" }}>Save auto-complete</button>
        </form>
      </section>

      <section id="accounts" className="stack" style={{ scrollMarginTop: 70 }}>
        <h2 className="section-title">Accounts</h2>
        <p className="muted" style={{ margin: 0 }}>Staff: everyday work. Lead: also handoffs, tasks and clearing tent flags. Admin: also exits and suspensions, TOS notices, coverage, accounts and the activity log.</p>
        <FilterList target="accounts" rows=".acct" groups=".acct-group" placeholder="Search people" />

        {noLogin.length > 0 && <div className="card list acct-group">
          <h3 style={{ margin: 0 }}>On the staff list, no login yet</h3>
          {noLogin.map((s) => (
            <div key={s.id} className="li row acct" data-q={s.full_name} style={{ flexWrap: "wrap" }}>
              <b className="grow">{s.full_name}</b>
              <InviteForm staffId={s.id} name={s.full_name} />
            </div>
          ))}
        </div>}

        {(invites ?? []).length > 0 && <div className="card list acct-group">
          <h3 style={{ margin: 0 }}>Invites waiting</h3>
          {(invites ?? []).map((i) => (
            <div key={i.email} className="li acct" data-q={`${i.email} ${staffName.get(i.staff_id ?? "") ?? ""}`}>
              <div><b>{staffName.get(i.staff_id ?? "") ?? i.email}</b> <span className="muted">{i.email} · {ROLE_LABEL[i.role as Role]}</span></div>
              <div className="row"><InviteLinks email={i.email} token={i.token} name={staffName.get(i.staff_id ?? "") ?? ""} />
                <form action={cancelInvite.bind(null, i.email)} style={{ marginLeft: "auto" }}><button className="btn small danger">Cancel</button></form></div>
            </div>
          ))}
        </div>}

        <div className="card list acct-group">
          <div className="row"><h3 className="grow" style={{ margin: 0 }}>Logins</h3><InviteForm staffId={null} name="" /></div>
          {(people ?? []).map((p) => (
            <form key={p.id} action={setMember.bind(null, p.id)} className="li acct" data-q={`${p.full_name} ${p.email}`}>
              <div><b>{p.full_name || p.email}</b> <span className="muted">{p.email}</span>{!p.active && <span className="tag warn" style={{ marginLeft: 6 }}>Inactive</span>}<br />
                <span className="muted" style={{ fontSize: ".8rem" }}>Last on {ago(seen.get(p.id))}</span></div>
              {p.id === me.id ? <span className="muted">You · {ROLE_LABEL[p.role as Role]}</span> : (
                <div className="row">
                  <select name="role" defaultValue={p.role} style={{ width: "auto" }} aria-label="Role">{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
                  <select name="staff" defaultValue={linked.get(p.id)?.id ?? ""} style={{ width: "auto" }} aria-label="Staff member"><option value="">No staff link</option>{staff.filter((s) => !s.profile_id || s.profile_id === p.id).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select>
                  <label className="check"><input type="checkbox" name="active" defaultChecked={p.active} />Active</label>
                  <button className="btn small primary">Save</button>
                  <button className="btn small" formAction={signOutPerson.bind(null, p.id)}>Sign out on all devices</button>
                  <details style={{ flexBasis: "100%" }}>
                    <summary className="muted" style={{ fontSize: ".85rem" }}>Remove login</summary>
                    <p className="muted" style={{ margin: "6px 0", fontSize: ".85rem" }}>Their login stops working for good and they&apos;re signed out. Past work keeps their name. To take them off the staff list too, remove them from their staff page on Team.</p>
                    <button className="btn small danger" formAction={removeLogin.bind(null, p.id)}>Remove {p.full_name || p.email}&apos;s login</button>
                  </details>
                </div>
              )}
            </form>
          ))}
        </div>
      </section>
    </>
  );
}

import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { canHandoff, requireLead, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { loadTents } from "@/lib/ops/tents";
import { dayLabel, shelterNow } from "@/lib/ops/time";
import { ROUND_SHORT, STATUS_LABEL, needsEscalation, type Check } from "@/lib/ops/wellness";

// Intake into an open tent: everyone. Move, exit, edit, tent status, escalation review: Lead and Admin
// (owner's rule; also enforced by row-level security). Client data: full name, tent, UID only.

const text = (fd: FormData, k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
function back(id: string, msg: string): never { revalidatePath("/ops", "layout"); redirect(`/ops/tents/${id}?${msg}`); }

async function intake(tentId: string, fd: FormData) {
  "use server";
  const me = await requireUser();
  const full_name = text(fd, "full_name", 120), uid = text(fd, "uid", 40);
  if (!full_name) back(tentId, "err=name");
  const sb = await supabase();
  const { data: t } = await sb.from("tents").select("status").eq("id", tentId).maybeSingle();
  if (t?.status !== "open") back(tentId, "err=offline");
  const { error } = await sb.from("participants").insert({ full_name, uid, tent_id: tentId, created_by: me.id });
  back(tentId, error ? (error.code === "23505" ? "err=uid" : "err=save") : "ok=in");
}

async function editPerson(tentId: string, pid: string, fd: FormData) {
  "use server";
  await requireLead();
  const full_name = text(fd, "full_name", 120);
  if (!full_name) back(tentId, "err=name");
  const { error } = await (await supabase()).from("participants").update({ full_name, uid: text(fd, "uid", 40) }).eq("id", pid);
  back(tentId, error ? (error.code === "23505" ? "err=uid" : "err=save") : "ok=saved");
}

async function move(tentId: string, pid: string, fd: FormData) {
  "use server";
  await requireLead();
  const to = text(fd, "to", 40);
  const sb = await supabase();
  const { data: t } = await sb.from("tents").select("id,status").eq("id", to).maybeSingle();
  if (!t || t.status !== "open") back(tentId, "err=move");
  const { error } = await sb.from("participants").update({ tent_id: to }).eq("id", pid).eq("active", true);
  if (error) back(tentId, "err=save");
  revalidatePath("/ops", "layout"); redirect(`/ops/tents/${to}?ok=moved`);
}

async function exitPerson(tentId: string, pid: string, fd: FormData) {
  "use server";
  await requireLead();
  const { error } = await (await supabase()).from("participants")
    .update({ active: false, tent_id: null, exited_on: shelterNow().day, exit_reason: text(fd, "reason", 200) }).eq("id", pid);
  back(tentId, error ? "err=save" : "ok=exited");
}

async function reviewed(tentId: string, pid: string) {
  "use server";
  await requireLead();
  await (await supabase()).from("participants").update({ reviewed_at: new Date().toISOString() }).eq("id", pid);
  back(tentId, "ok=reviewed");
}

async function saveTent(tentId: string, fd: FormData) {
  "use server";
  await requireLead();
  const sb = await supabase();
  const status = fd.get("status") === "offline" ? "offline" : "open";
  if (status === "offline") {
    const { count } = await sb.from("participants").select("id", { count: "exact", head: true }).eq("tent_id", tentId).eq("active", true);
    if (count) back(tentId, "err=occupied");
  }
  const { error } = await sb.from("tents").update({ status, note: text(fd, "note", 200) }).eq("id", tentId);
  back(tentId, error ? "err=save" : "ok=tent");
}

const MSG: Record<string, string> = {
  "err=name": "Enter the person's full name.", "err=uid": "That UID is already on someone in a tent.", "err=save": "Couldn't save. Try again.",
  "err=offline": "This tent is offline. Open it first.", "err=move": "Pick an open tent to move to.", "err=occupied": "Move or exit the people in this tent first.",
  "ok=in": "Moved in.", "ok=saved": "Saved.", "ok=moved": "Moved to this tent.", "ok=exited": "Exited. They're off the roster.",
  "ok=reviewed": "Marked as reviewed. The alert clears until they miss again.", "ok=tent": "Tent saved.",
};

export default async function TentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  const me = await requireUser();
  const lead = canHandoff(me);
  const { id } = await params;
  const sp = await searchParams;
  const msg = sp.err ? MSG[`err=${sp.err}`] : sp.ok ? MSG[`ok=${sp.ok}`] : null;
  const sb = await supabase();
  const { data: tent } = await sb.from("tents").select("id,site_code,code,status,note").eq("id", id).maybeSingle();
  if (!tent) notFound();
  const { tents, inTent, checks, streak } = await loadTents(sb, shelterNow().day, tent.site_code);
  const { data: site } = await sb.from("sites").select("name").eq("code", tent.site_code).maybeSingle();
  const ps = inTent.get(tent.id) ?? [];
  const vacant = tents.filter((t) => t.status === "open" && t.id !== tent.id && !inTent.get(t.id)?.length);
  const recent = (pid: string) => (checks as Check[]).filter((c) => c.participant_id === pid)
    .sort((a, b) => b.day.localeCompare(a.day) || b.round.localeCompare(a.round)).slice(0, 6);

  return (
    <>
      <div>
        <Link className="eyebrow" href={`/ops/tents?site=${tent.site_code}`}>‹ {site?.name ?? tent.site_code} tents</Link>
        <h1 className="page-title">Tent {tent.code} {tent.status === "offline" && <span className="tag">Offline</span>}</h1>
      </div>
      {msg && <div className={sp.err ? "err" : "flag"}>{msg}</div>}

      {ps.map((p) => {
        const s = streak(p.id);
        return (
          <section key={p.id} className="card stack">
            <div className="row"><h2 className="section-title grow">{p.full_name}</h2><span className="muted">{p.uid || "No UID"}</span></div>
            {s.streak >= 2 && <div className={s.streak >= 3 ? "err" : "flag"}>{s.streak} missed checks in a row.{s.streak >= 3 && needsEscalation(s, p.reviewed_at) ? " Needs a lead or the program manager to follow up." : ""}</div>}
            {lead && needsEscalation(s, p.reviewed_at) && <form action={reviewed.bind(null, tent.id, p.id)}><button className="btn small">Mark followed up</button></form>}
            <div className="chips">{recent(p.id).map((c) => (
              <span key={c.day + c.round} className={`chip ${c.status === "not_present" ? "miss" : ""}`}>{dayLabel(c.day, { month: "short", day: "numeric" })} {ROUND_SHORT[c.round]}: {STATUS_LABEL[c.status]}</span>
            ))}{recent(p.id).length === 0 && <span className="muted">No checks yet.</span>}</div>
            {lead && <>
              <details><summary>Edit name or UID</summary>
                <form action={editPerson.bind(null, tent.id, p.id)} className="stack" style={{ marginTop: 8 }}>
                  <input className="input" name="full_name" defaultValue={p.full_name} maxLength={120} required aria-label="Full name" />
                  <input className="input" name="uid" defaultValue={p.uid} maxLength={40} placeholder="Clarity UID" aria-label="Clarity UID" />
                  <button className="btn small">Save</button>
                </form></details>
              <details><summary>Move to another tent</summary>
                <form action={move.bind(null, tent.id, p.id)} className="row" style={{ marginTop: 8 }}>
                  <select className="input grow" name="to" required aria-label="Move to tent">
                    <option value="">Pick a vacant tent</option>
                    {vacant.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}
                  </select>
                  <button className="btn small">Move</button>
                </form></details>
              <details><summary>Exit from the program</summary>
                <form action={exitPerson.bind(null, tent.id, p.id)} className="stack" style={{ marginTop: 8 }}>
                  <input className="input" name="reason" maxLength={200} placeholder="Reason, e.g. housed, moved out, no-show" aria-label="Exit reason" />
                  <button className="btn small danger">Exit</button>
                </form></details>
            </>}
          </section>
        );
      })}

      {tent.status === "open" && ps.length === 0 && <section className="card stack">
        <h2 className="section-title">Move someone in</h2>
        <form action={intake.bind(null, tent.id)} className="stack">
          <input className="input" name="full_name" maxLength={120} required placeholder="Full name" aria-label="Full name" autoComplete="off" />
          <input className="input" name="uid" maxLength={40} placeholder="Clarity UID" aria-label="Clarity UID" autoComplete="off" />
          <button className="btn primary">Move in</button>
        </form>
        <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>Name, tent and UID only. No birthdays or health info.</p>
      </section>}

      {lead && <section className="card stack">
        <h2 className="section-title">Tent</h2>
        <form action={saveTent.bind(null, tent.id)} className="stack">
          <select className="input" name="status" defaultValue={tent.status} aria-label="Tent status">
            <option value="open">Open</option><option value="offline">Offline (can&apos;t be used)</option>
          </select>
          <input className="input" name="note" defaultValue={tent.note} maxLength={200} placeholder="Tent note, e.g. torn rain fly" aria-label="Tent note" />
          <button className="btn small">Save tent</button>
        </form>
      </section>}
    </>
  );
}

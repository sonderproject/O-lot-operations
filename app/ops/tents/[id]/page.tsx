import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { canHandoff, requireAdmin, requireLead, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { loadTents } from "@/lib/ops/tents";
import ChoiceField from "@/components/ops/ChoiceField";
import { loadChoices } from "@/lib/ops/choices";
import { addDays, dayLabel, shelterNow } from "@/lib/ops/time";
import { ROUND_SHORT, STATUS_LABEL, byTent, needsEscalation, type Check } from "@/lib/ops/wellness";
import { KIND, KINDS, shortDate, type Kind } from "@/lib/ops/records";
import { deleteFile } from "@/lib/ops/files-actions";
import Uploader from "@/components/ops/Uploader";
import { shortDay } from "@/lib/ops/items";
import { giveFromBed } from "@/lib/ops/item-actions";

// Intake, edits and moves: everyone (owner, 2026-12-16). Exit, tent status, escalation review: Lead and Admin
// (also enforced by row-level security). Each person's tracker records and signed forms show here.

const text = (fd: FormData, k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
function back(id: string, msg: string): never { revalidatePath("/ops", "layout"); redirect(`/ops/tents/${id}?${msg}`); }

async function intake(tentId: string, fd: FormData) {
  "use server";
  const me = await requireUser();
  const full_name = text(fd, "full_name", 120), uid = text(fd, "uid", 40);
  if (!full_name) back(tentId, "err=name");
  const sb = await supabase();
  const { data: t } = await sb.from("tents").select("status,needs_cleanout,needs_replacement").eq("id", tentId).maybeSingle();
  if (t?.status !== "open") back(tentId, "err=offline");
  if (t.needs_cleanout || t.needs_replacement) back(tentId, "err=notready");
  const { error } = await sb.from("participants").insert({ full_name, uid, tent_id: tentId, created_by: me.id });
  back(tentId, error ? (error.code === "23505" ? "err=uid" : error.hint === "tent_not_ready" ? "err=notready" : "err=save") : "ok=in");
}

async function editPerson(tentId: string, pid: string, fd: FormData) {
  "use server";
  await requireUser();
  const full_name = text(fd, "full_name", 120);
  if (!full_name) back(tentId, "err=name");
  const { error } = await (await supabase()).from("participants").update({ full_name, uid: text(fd, "uid", 40) }).eq("id", pid);
  back(tentId, error ? (error.code === "23505" ? "err=uid" : "err=save") : "ok=saved");
}

async function move(tentId: string, pid: string, fd: FormData) {
  "use server";
  await requireUser();
  const to = text(fd, "to", 40);
  const sb = await supabase();
  const { data: t } = await sb.from("tents").select("id,status,needs_cleanout,needs_replacement").eq("id", to).maybeSingle();
  if (!t || t.status !== "open" || t.needs_cleanout || t.needs_replacement) back(tentId, "err=move");
  const { error } = await sb.from("participants").update({ tent_id: to }).eq("id", pid).eq("active", true);
  if (error) back(tentId, "err=save");
  revalidatePath("/ops", "layout"); redirect(`/ops/tents/${to}?ok=moved`);
}

async function exitPerson(tentId: string, pid: string, fd: FormData) {
  "use server";
  const me = await requireAdmin(); // exits are Admin only (owner, 2026-12-17)
  const sb = await supabase();
  const { data: p } = await sb.from("participants").select("full_name,uid,created_at").eq("id", pid).maybeSingle();
  const { data: t } = await sb.from("tents").select("code").eq("id", tentId).maybeSingle();
  const reason = text(fd, "reason", 200), day = shelterNow().day;
  const { error } = await sb.from("participants").update({ active: false, tent_id: null, exited_on: day, exit_reason: reason }).eq("id", pid);
  if (!error && p) await sb.from("records").insert({ kind: "exit", participant_id: pid, client_name: p.full_name, uid: p.uid, tent: t?.code ?? "", day,
    fields: { reason, ...(text(fd, "suspension", 60) ? { suspension: text(fd, "suspension", 60) } : {}) }, note: text(fd, "note", 2000), created_by: me.id, updated_by: me.id });
  back(tentId, error ? "err=save" : "ok=exited");
}

async function setAnimals(tentId: string, fd: FormData) {
  "use server";
  await requireUser();
  const n = Math.max(0, Math.min(20, Number(fd.get("animals")) || 0));
  const { error } = await (await supabase()).rpc("set_tent_animals", { p_tent: tentId, p_n: n });
  back(tentId, error ? "err=save" : "ok=animals");
}

async function reviewed(tentId: string, pid: string) {
  "use server";
  await requireLead();
  await (await supabase()).from("participants").update({ reviewed_at: new Date().toISOString() }).eq("id", pid);
  back(tentId, "ok=reviewed");
}

async function setFlag(tentId: string, flag: "cleanout" | "replacement", on: boolean) {
  "use server";
  const me = await requireUser();
  if (!on && !canHandoff(me)) back(tentId, "err=flaglead");
  const { error } = await (await supabase()).rpc("set_tent_flag", { p_tent: tentId, p_flag: flag, p_on: on });
  back(tentId, error ? "err=save" : on ? "ok=flagged" : "ok=cleared");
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
  "err=name": "Enter the person's full name.", "err=uid": "That UID is already on someone in a bed.", "err=save": "Couldn't save. Try again.",
  "err=offline": "This bed is offline. Open it first.", "err=move": "Pick a bed that's open and whose tent isn't flagged for clean-out or replacement.",
  "err=notready": "This bed's tent needs a clean-out or replacement first. A Lead or Admin marks it done.", "err=flaglead": "A Lead or Admin marks clean-outs and replacements done.",
  "ok=flagged": "Flagged. It shows on Today, Roster and the map.", "ok=cleared": "Marked done.", "err=occupied": "Move or exit the people in this bed first.",
  "ok=in": "Moved in.", "ok=saved": "Saved.", "ok=moved": "Moved to this bed.", "ok=exited": "Exited. They're off the roster.",
  "ok=item": "Item marked as given.",
  "ok=reviewed": "Marked as reviewed. The alert clears until they miss again.", "ok=tent": "Saved.", "ok=animals": "Animal count saved.",
};

export default async function TentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  const me = await requireUser();
  const lead = canHandoff(me);
  const admin = me.role === "admin";
  const { id } = await params;
  const sp = await searchParams;
  const msg = sp.err ? MSG[`err=${sp.err}`] : sp.ok ? MSG[`ok=${sp.ok}`] : null;
  const sb = await supabase();
  const { data: tent } = await sb.from("tents").select("id,site_code,code,status,note,animals,needs_cleanout,needs_replacement").eq("id", id).maybeSingle();
  if (!tent) notFound();
  const [{ tents, inTent, streak }, { data: site }, choices] = await Promise.all([
    loadTents(sb, shelterNow().day, tent.site_code),
    sb.from("sites").select("name").eq("code", tent.site_code).maybeSingle(),
    loadChoices(sb),
  ]);
  const ps = inTent.get(tent.id) ?? [];
  const flagged = tent.needs_cleanout || tent.needs_replacement;
  const targets = tents.filter((t) => t.status === "open" && !t.needs_cleanout && !t.needs_replacement && t.id !== tent.id)
    .sort((a, b) => (inTent.get(a.id)?.length ?? 0) - (inTent.get(b.id)?.length ?? 0) || byTent(a.code, b.code));
  const pids = ps.map((p) => p.id);
  const [{ data: recs }, { data: files }, { data: checks }] = pids.length ? await Promise.all([
    sb.from("records").select("id,kind,participant_id,day,status,fields").in("participant_id", pids).order("day", { ascending: false, nullsFirst: false }),
    sb.from("files").select("id,participant_id,name,created_at,uploaded_by").eq("kind", "client").in("participant_id", pids).order("created_at", { ascending: false }),
    sb.from("wellness_checks").select("participant_id,day,round,status,checked_at").in("participant_id", pids).gte("day", addDays(shelterNow().day, -21)),
  ]) : [{ data: [] }, { data: [] }, { data: [] }];
  const [{ data: lists }, { data: items }] = pids.length ? await Promise.all([
    sb.from("item_lists").select("id,name,closed_at").order("created_at", { ascending: false }),
    sb.from("item_given").select("id,list_id,participant_id,qty,given_at").in("participant_id", pids).order("given_at", { ascending: false }),
  ]) : [{ data: [] }, { data: [] }];
  const itemsFor = (pid: string) => (items ?? []).filter((i) => i.participant_id === pid);
  const listName = new Map((lists ?? []).map((l) => [l.id, l.name as string]));
  const listsFor = (pid: string) => (lists ?? []).filter((l) => !l.closed_at && !itemsFor(pid).some((i) => i.list_id === l.id));
  const recsFor = (pid: string) => (recs ?? []).filter((r) => r.participant_id === pid) as { id: string; kind: Kind; day: string | null; status: string; fields: Record<string, string> }[];
  const filesFor = (pid: string) => (files ?? []).filter((f) => f.participant_id === pid);
  const recent = (pid: string) => ((checks ?? []) as Check[]).filter((c) => c.participant_id === pid)
    .sort((a, b) => b.day.localeCompare(a.day) || b.round.localeCompare(a.round)).slice(0, 6);

  return (
    <>
      <div>
        <Link className="eyebrow" href={`/ops/tents?site=${tent.site_code}`}>‹ {site?.name ?? tent.site_code} roster</Link>
        <h1 className="page-title">Bed {tent.code} {tent.status === "offline" && <span className="tag">Offline</span>}
          {tent.needs_cleanout && <span className="tag warn" style={{ marginLeft: 6 }}>Needs clean-out</span>}
          {tent.needs_replacement && <span className="tag warn" style={{ marginLeft: 6 }}>Needs replacement</span>}</h1>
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
            <details><summary>Service items ({itemsFor(p.id).length})</summary>
              <div className="chips" style={{ marginTop: 6 }}>
                {itemsFor(p.id).map((i) => <Link key={i.id} className="chip" href={`/ops/items/${i.list_id}`}>{listName.get(i.list_id) ?? "Item"}{i.qty > 1 ? ` ×${i.qty}` : ""} · {shortDay(i.given_at)}</Link>)}
                {itemsFor(p.id).length === 0 && <span className="muted">Nothing given yet.</span>}
              </div>
              {listsFor(p.id).length > 0 ? <form action={giveFromBed.bind(null, tent.id, p.id)} className="row" style={{ marginTop: 6 }}>
                <select className="input grow" name="list" required aria-label="Item to give">
                  <option value="">Pick an item</option>
                  {listsFor(p.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
                <button className="btn small primary">Give</button>
              </form> : <p style={{ margin: "6px 0 0" }}><Link href="/ops/items">Start a list in Service Item Tracker</Link></p>}
            </details>
            <details><summary>Records ({recsFor(p.id).length})</summary>
              <div className="list" style={{ marginTop: 6 }}>
                {recsFor(p.id).map((r) => (
                  <Link key={r.id} href={`/ops/records/${r.id}`} className="li rec">
                    <div><b>{KIND[r.kind].label}</b>{r.status && <> · {r.status}</>}</div>
                    <div className="muted" style={{ fontSize: ".85rem" }}>{[shortDate(r.day), r.fields?.item || r.fields?.reason || r.fields?.need || r.fields?.category || r.fields?.group].filter(Boolean).join(" · ") || "Open for the Clarity note"}</div>
                  </Link>
                ))}
                {recsFor(p.id).length === 0 && <p className="muted">No records yet.</p>}
              </div>
              <form action="/ops/records" className="row" style={{ marginTop: 6 }}>
                <input type="hidden" name="pid" value={p.id} />
                <select className="input grow" name="k" aria-label="Tracker">
                  {KINDS.filter((k) => !k.adminOnly || admin).map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
                </select>
                <button className="btn small">Add record</button>
              </form>
            </details>
            <details><summary>Signed forms ({filesFor(p.id).length})</summary>
              <div className="list" style={{ marginTop: 6 }}>
                {filesFor(p.id).map((f) => (
                  <div key={f.id} className="li"><div className="row">
                    <a className="grow" href={`/ops/files/${f.id}`}>{f.name}</a>
                    <span className="muted" style={{ fontSize: ".8rem" }}>{new Date(f.created_at).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric" })}</span>
                    {(lead || f.uploaded_by === me.id) && <form action={deleteFile.bind(null, f.id)}><button className="btn small danger">Remove</button></form>}
                  </div></div>
                ))}
              </div>
              <div style={{ marginTop: 6 }}><Uploader kind="client" pid={p.id} label="Upload a signed form" /></div>
            </details>
            <details><summary>Edit name or UID</summary>
                <form action={editPerson.bind(null, tent.id, p.id)} className="stack" style={{ marginTop: 8 }}>
                  <input className="input" name="full_name" defaultValue={p.full_name} maxLength={120} required aria-label="Full name" />
                  <input className="input" name="uid" defaultValue={p.uid} maxLength={40} placeholder="Clarity UID" aria-label="Clarity UID" />
                  <button className="btn small">Save</button>
                </form></details>
              <div className="stack" style={{ gap: 4 }}><span className="muted" style={{ fontSize: ".85rem" }}>Move to another bed</span>
                <form action={move.bind(null, tent.id, p.id)} className="row">
                  <select className="input grow" name="to" required aria-label="Move to bed">
                    <option value="">Pick a bed</option>
                    {targets.map((t) => { const n = inTent.get(t.id)?.length ?? 0; return <option key={t.id} value={t.id}>{t.code}{n ? ` (${n} in it)` : " (vacant)"}</option>; })}
                  </select>
                  <button className="btn small primary">Move</button>
                </form></div>
              {admin && <details><summary>Exit from the program</summary>
                <form action={exitPerson.bind(null, tent.id, p.id)} className="stack" style={{ marginTop: 8 }}>
                  <label>Reason for exit<ChoiceField name="reason" max={200} options={choices.exit_reason ?? []} label="Reason for exit" /></label>
                  <label>Suspension time, if any<ChoiceField name="suspension" max={60} options={choices.suspension_time ?? []} label="Suspension time" /></label>
                  <textarea name="note" maxLength={2000} rows={2} placeholder="Notes (optional)" aria-label="Exit notes" />
                  <button className="btn small danger">Exit</button>
                  <span className="muted" style={{ fontSize: ".85rem" }}>This also adds an entry to Records → Exits.</span>
                </form></details>}
          </section>
        );
      })}

      {tent.status === "open" && ps.length === 0 && flagged && <p className="muted">This bed takes a move-in once the tent clean-out or replacement is marked done.</p>}
      {tent.status === "open" && ps.length === 0 && !flagged && <section className="card stack">
        <h2 className="section-title">Move someone in</h2>
        <form action={intake.bind(null, tent.id)} className="stack">
          <input className="input" name="full_name" maxLength={120} required placeholder="Full name" aria-label="Full name" autoComplete="off" />
          <input className="input" name="uid" maxLength={40} placeholder="Clarity UID" aria-label="Clarity UID" autoComplete="off" />
          <button className="btn primary">Move in</button>
        </form>
        <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>Name, bed and UID here. Other details go in Records.</p>
      </section>}

      <section className="card stack">
        <h2 className="section-title">Tent condition</h2>
        {([["cleanout", "clean-out", !!tent.needs_cleanout], ["replacement", "replacement", !!tent.needs_replacement]] as const).map(([k, label, on]) => (
          <div key={k} className="row">
            <span className="grow">{on ? <span className="tag warn">Needs {label}</span> : <span className="muted">No {label} needed</span>}</span>
            {!on && <form action={setFlag.bind(null, tent.id, k, true)}><button className="btn small">Needs {label}</button></form>}
            {on && lead && <form action={setFlag.bind(null, tent.id, k, false)}><button className="btn small primary">{k === "cleanout" ? "Clean-out done" : "Replaced"}</button></form>}
          </div>
        ))}
        {flagged && !lead && <span className="muted" style={{ fontSize: ".85rem" }}>A Lead or Admin marks it done.</span>}
      </section>

      <section className="card stack">
        <h2 className="section-title">Animals at this bed</h2>
        <form action={setAnimals.bind(null, tent.id)} className="row">
          <input className="input" style={{ width: 90 }} type="number" name="animals" min={0} max={20} defaultValue={tent.animals ?? 0} aria-label="Number of animals" />
          <button className="btn small">Save</button>
        </form>
      </section>

      {lead && <section className="card stack">
        <h2 className="section-title">Bed status and tent note</h2>
        <form action={saveTent.bind(null, tent.id)} className="stack">
          <select className="input" name="status" defaultValue={tent.status} aria-label="Bed status">
            <option value="open">Open</option><option value="offline">Offline (can&apos;t be used)</option>
          </select>
          <input className="input" name="note" defaultValue={tent.note} maxLength={200} placeholder="Tent note, e.g. torn rain fly" aria-label="Tent note" />
          <button className="btn small">Save</button>
        </form>
      </section>}
    </>
  );
}

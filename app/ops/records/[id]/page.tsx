import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { canHandoff, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { KIND, clarityNote, isKind, shortDate, show, type Rec } from "@/lib/ops/records";
import { deleteRecord, logClarity, saveRecord } from "@/lib/ops/records-actions";
import RecordFields from "@/components/ops/RecordFields";
import { loadChoices, loadStaffNames } from "@/lib/ops/choices";
import ClarityNote from "@/components/ops/ClarityNote";

const MSG: Record<string, string> = {
  "err=save": "Couldn't save. Try again.", "err=name": "Enter the client's full name.", "err=lead": "Only a Lead or Admin can do this.", "err=admin": "Only an Admin can change exits and suspensions.",
  "ok=added": "Added.", "ok=saved": "Saved.",
};

export default async function RecordPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  const me = await requireUser();
  const lead = canHandoff(me);
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sb = await supabase();
  const { data } = await sb.from("records").select("id,kind,participant_id,client_name,uid,tent,day,status,fields,note,created_at,updated_at,created_by,updated_by").eq("id", id).maybeSingle();
  if (!data || !isKind(data.kind)) notFound();
  const r = data as Rec & { created_by: string | null; updated_by: string | null };
  const def = KIND[r.kind];
  const canEdit = !def.adminOnly || me.role === "admin";
  const ids = [r.created_by, r.updated_by].filter(Boolean) as string[];
  const [{ data: who }, { data: p }, choices, staffNames] = await Promise.all([
    ids.length ? sb.from("profiles").select("id,full_name,email").in("id", ids) : Promise.resolve({ data: [] as { id: string; full_name: string; email: string }[] }),
    r.participant_id ? sb.from("participants").select("id,active,tent_id").eq("id", r.participant_id).maybeSingle() : Promise.resolve({ data: null }),
    loadChoices(sb),
    loadStaffNames(sb),
  ]);
  const name = (x: string | null) => (x ? (who ?? []).find((w) => w.id === x)?.full_name || "Someone" : "Sheet import");
  const msg = sp.err ? MSG[`err=${sp.err}`] : sp.ok ? MSG[`ok=${sp.ok}`] : null;
  const when = (t?: string) => (t ? new Date(t).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");

  return (
    <>
      <div>
        <Link className="eyebrow" href={`/ops/records?k=${r.kind}`}>‹ {def.label}</Link>
        <h1 className="page-title">{r.client_name}</h1>
        <p className="muted" style={{ margin: "4px 0 0" }}>
          {[r.tent && `Tent ${r.tent}`, r.uid ? `UID ${r.uid}` : "No UID"].filter(Boolean).join(" · ")}
          {p?.tent_id && p.active && <> · <Link href={`/ops/tents/${p.tent_id}`}>Open their tent</Link></>}
        </p>
      </div>
      {msg && <div className={sp.err ? "err" : "flag"}>{msg}</div>}

      <section className="card stack">
        <div className="row"><h2 className="section-title grow">{def.one[0].toUpperCase() + def.one.slice(1)}</h2>{r.status && <span className="tag warn">{r.status}</span>}</div>
        <dl className="kv">
          <dt>{def.dayLabel}</dt><dd>{shortDate(r.day) || "—"}</dd>
          {def.fields.filter((f) => r.fields?.[f.key]).map((f) => <Fragment key={f.key}><dt>{f.label}</dt><dd>{show(f, r.fields[f.key])}</dd></Fragment>)}
          {r.note && <><dt>Notes</dt><dd style={{ whiteSpace: "pre-wrap" }}>{r.note}</dd></>}
        </dl>
        <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>Added by {name(r.created_by)} {when(r.created_at)}{r.updated_by && r.updated_at !== r.created_at ? ` · changed by ${name(r.updated_by)} ${when(r.updated_at)}` : ""}</p>
      </section>

      <section className="card stack">
        <h2 className="section-title">Note for Clarity</h2>
        <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>Check the name and Clarity UID first. Edit if needed, then copy and paste into Clarity.</p>
        <ClarityNote id={r.id} initial={clarityNote(r)} log={logClarity} />
      </section>

      {canEdit && (
        <details className="card">
          <summary>Edit</summary>
          <form action={saveRecord.bind(null, r.id)} className="stack" style={{ marginTop: 10 }}>
            {!r.participant_id && (
              <div className="grid2">
                <label>Full name<input className="input" name="client_name" defaultValue={r.client_name} maxLength={160} required /></label>
                <label>Clarity UID<input className="input" name="uid" defaultValue={r.uid} maxLength={60} /></label>
                <label>Tent<input className="input" name="tent" defaultValue={r.tent} maxLength={20} /></label>
              </div>
            )}
            <RecordFields kind={r.kind} r={r} choices={choices} staffNames={staffNames} />
            <button className="btn primary">Save</button>
          </form>
        </details>
      )}
      {lead && (
        <form action={deleteRecord.bind(null, r.id)}><button className="btn small danger">Remove this {def.one}</button></form>
      )}
    </>
  );
}

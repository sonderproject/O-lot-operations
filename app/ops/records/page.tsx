import Link from "next/link";
import { canHandoff, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { KIND, KINDS, isKind, shortDate, show, type Kind, type Rec } from "@/lib/ops/records";
import { addRecord } from "@/lib/ops/records-actions";
import RecordFields from "@/components/ops/RecordFields";
import FilterList from "@/components/ops/FilterList";
import ExportLinks from "@/components/ops/ExportLinks";
import { byTent } from "@/lib/ops/wellness";
import { fetchAll } from "@/lib/ops/fetch-all";

// Roster trackers (owner, 2026-12-16). Links carry ids and the tracker name only, never client names.
const MSG: Record<string, string> = {
  "err=save": "Couldn't save. Try again.", "err=name": "Pick a client or type their full name.",
  "err=lead": "Only a Lead or Admin can add or change this.", "ok=removed": "Removed.",
};

export default async function Records({ searchParams }: { searchParams: Promise<{ k?: string; status?: string; pid?: string; err?: string; ok?: string; new?: string }> }) {
  const me = await requireUser();
  const lead = canHandoff(me);
  const sp = await searchParams;
  const kind: Kind = isKind(sp.k) ? sp.k : "service";
  const def = KIND[kind];
  const status = def.statuses.includes(sp.status ?? "") ? sp.status! : "";
  const msg = sp.err ? MSG[`err=${sp.err}`] : sp.ok ? MSG[`ok=${sp.ok}`] : null;
  const sb = await supabase();

  const [allRows, kindCounts, { data: people }, { data: tents }] = await Promise.all([
    fetchAll<Rec>((a, b) => sb.from("records").select("id,kind,participant_id,client_name,uid,tent,day,status,fields,note,created_at")
      .eq("kind", kind).order("day", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).order("id").range(a, b)),
    Promise.all(KINDS.map((k) => sb.from("records").select("id", { count: "exact", head: true }).eq("kind", k.kind).then((r) => [k.kind, r.count ?? 0] as const))),
    sb.from("participants").select("id,full_name,tent_id").eq("active", true),
    sb.from("tents").select("id,code"),
  ]);
  const rows = status ? allRows.filter((r) => r.status === status) : allRows;
  const n = (k: string) => kindCounts.find(([x]) => x === k)?.[1] ?? 0;
  const tentCode = new Map((tents ?? []).map((t) => [t.id, t.code]));
  const roster = (people ?? []).map((p) => ({ id: p.id, name: p.full_name, tent: tentCode.get(p.tent_id ?? "") ?? "" }))
    .sort((a, b) => byTent(a.tent, b.tent) || a.name.localeCompare(b.name));
  const canAdd = !def.leadOnly || lead;
  const pid = roster.some((p) => p.id === sp.pid) ? sp.pid! : "";
  const summary = (r: Rec) => def.fields.filter((f) => f.key !== "group" && r.fields?.[f.key]).slice(0, 3).map((f) => show(f, r.fields[f.key])).join(" · ");
  const statusCounts = def.statuses.map((x) => [x, allRows.filter((r) => r.status === x).length] as const);

  return (
    <>
      <div><div className="eyebrow">Roster trackers</div><h1 className="page-title">Records</h1></div>
      {msg && <div className={sp.err ? "err" : "flag"}>{msg}</div>}
      <nav className="tabs" aria-label="Trackers">
        {KINDS.map((k) => (
          <Link key={k.kind} href={`/ops/records?k=${k.kind}`} className={`nav${k.kind === kind ? " on" : ""}`}>{k.label} <small className="muted">{n(k.kind)}</small></Link>
        ))}
      </nav>

      {canAdd && (
        <details className="card" open={!!pid || sp.new === "1"}>
          <summary>Add {def.one}</summary>
          <form action={addRecord} className="stack" style={{ marginTop: 10 }}>
            <input type="hidden" name="kind" value={kind} />
            <label>Client
              <select className="input" name="pid" defaultValue={pid}>
                <option value="">Someone not on the roster (type below)</option>
                {roster.map((p) => <option key={p.id} value={p.id}>{p.tent ? `${p.tent} · ` : ""}{p.name}</option>)}
              </select></label>
            <div className="grid2">
              <input className="input" name="client_name" maxLength={160} placeholder="Full name (if not on the roster)" aria-label="Full name" autoComplete="off" />
              <input className="input" name="uid" maxLength={60} placeholder="Clarity UID" aria-label="Clarity UID" autoComplete="off" />
            </div>
            <RecordFields kind={kind} />
            <button className="btn primary">Add</button>
          </form>
        </details>
      )}

      <section className="card stack">
        <div className="row">
          <h2 className="section-title grow">{def.label}</h2>
          <ExportLinks list={kind} status={status} />
        </div>
        {kind === "income" && (
          <div className="stats">{statusCounts.filter(([, c]) => c).map(([x, c]) => <div key={x}><b>{c}</b><span>{x}</span></div>)}</div>
        )}
        {def.statuses.length > 0 && (
          <div className="chips">
            <Link className={`chip${!status ? " me" : ""}`} href={`/ops/records?k=${kind}`}>All</Link>
            {statusCounts.map(([x, c]) => <Link key={x} className={`chip${status === x ? " me" : ""}`} href={`/ops/records?k=${kind}&status=${encodeURIComponent(x)}`}>{x} <small>{c}</small></Link>)}
          </div>
        )}
        <FilterList target="reclist" />
        <div id="reclist" className="list">
          {rows.length === 0 && <p className="muted">Nothing here yet.</p>}
          {rows.map((r) => (
            <Link key={r.id} href={`/ops/records/${r.id}`} className="li rec" data-q={`${r.client_name} ${r.uid} ${r.tent} ${r.fields?.group ?? ""}`.toLowerCase()}>
              <div className="row" style={{ gap: 8 }}>
                {r.tent && <span className="tentcode">{r.tent}</span>}
                <b className="grow">{r.client_name}</b>
                {r.status && <span className={`tag${/complet|resolved|provided|ended/i.test(r.status) ? "" : " warn"}`}>{r.status}</span>}
              </div>
              <div className="muted" style={{ fontSize: ".85rem" }}>
                {[shortDate(r.day), r.fields?.group, summary(r)].filter(Boolean).join(" · ") || "No details"}
              </div>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}

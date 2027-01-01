import { ShowerHead, Clock, History, Trash2, Undo2 } from "lucide-react";
import { canHandoff, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import PageHead from "@/components/ui/PageHead";
import SectionHead from "@/components/ui/SectionHead";
import FilterList from "@/components/ops/FilterList";
import ClientPicker from "@/components/ops/ClientPicker";
import { byTent } from "@/lib/ops/wellness";
import { checkOutTowel, removeTowel, setTowelReturned } from "@/lib/ops/towel-actions";

// Towel & washcloth checkout (owner, 2027-01-01): the digital version of the paper sheet at the
// shower post. Pick the client, tap Check out (time is automatic), tap Returned when it comes back.
// Staff hold the client's badge until then.

const TZ = "America/Los_Angeles";
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
type Row = { id: string; client_name: string; uid: string; tent_code: string; out_at: string; returned_at: string | null; out_by: string | null; returned_by: string | null };

export default async function TowelsPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const sp = await searchParams;
  const me = await requireUser();
  const sb = await supabase();
  const dayAgo = new Date(Date.now() - 24 * 3600000).toISOString();
  const [{ data: out }, { data: back }, { data: people }, { data: tents }, { data: profs }] = await Promise.all([
    sb.from("towel_log").select("*").is("returned_at", null).order("out_at").limit(300),
    sb.from("towel_log").select("*").not("returned_at", "is", null).gte("returned_at", dayAgo).order("returned_at", { ascending: false }).limit(300),
    sb.from("participants").select("id,full_name,uid,tent_id").eq("active", true),
    sb.from("tents").select("id,code"),
    sb.from("profiles").select("id,full_name"),
  ]);
  const tentCode = new Map((tents ?? []).map((t) => [t.id, t.code]));
  const roster = (people ?? []).map((p) => ({ id: p.id, name: p.full_name, uid: p.uid ?? "", tent: tentCode.get(p.tent_id ?? "") ?? "" }))
    .sort((a, b) => byTent(a.tent, b.tent) || a.name.localeCompare(b.name));
  const who = new Map((profs ?? []).map((p) => [p.id, p.full_name as string]));
  const open = (out ?? []) as Row[];
  const lead = canHandoff(me);

  const Line = ({ r, children }: { r: Row; children?: React.ReactNode }) => (
    <div className="li row" style={{ alignItems: "flex-start" }}>
      <span className="tentcode">{r.tent_code || "—"}</span>
      <div className="grow stack" style={{ gap: 2 }}>
        <b>{r.client_name}{r.uid ? <span className="muted"> · {r.uid}</span> : null}</b>
        <span className="muted">Out {time(r.out_at)}{r.returned_at ? ` · Back ${time(r.returned_at)}` : ""}</span>
      </div>
      {children}
      {lead && <form action={removeTowel.bind(null, r.id)}><button className="btn small" aria-label="Remove this entry"><Trash2 size={14} aria-hidden="true" /></button></form>}
    </div>
  );

  return (
    <>
      <PageHead icon={ShowerHead} area="shelter" eyebrow={`${open.length} out now`} title="Towel checkout"
        sub="Hold the client's badge, tap Check out. When the towel and washcloth come back, tap Returned and give the badge back." />

      <section className="card">
        <SectionHead icon={ShowerHead} tone="forest" title="Check out" />
        {sp.ok && <div className="flag" role="status">Checked out. Hold the badge.</div>}
        <form key={sp.ok ?? "new"} action={checkOutTowel} className="stack" style={{ gap: 10 }}>
          <ClientPicker roster={roster} />
          <button className="btn primary">Check out</button>
        </form>
      </section>

      <FilterList placeholder="Search name, UID or bed" rows=".card.list > .li" groups="section.card.list" />

      <section className="card list">
        <SectionHead icon={Clock} tone="orange" title={`Out now (${open.length})`} />
        {open.length === 0 && <p className="muted li">Nothing out.</p>}
        {open.map((r) => <Line key={r.id} r={r}><form action={setTowelReturned.bind(null, r.id, true)}><button className="btn small primary">Returned</button></form></Line>)}
      </section>

      <section className="card list">
        <SectionHead icon={History} tone="new" title={`Returned, last 24 hours (${(back ?? []).length})`} />
        {(back ?? []).length === 0 && <p className="muted li">None yet.</p>}
        {((back ?? []) as Row[]).map((r) => <Line key={r.id} r={r}><form action={setTowelReturned.bind(null, r.id, false)}><button className="btn small" aria-label="Not returned yet"><Undo2 size={14} aria-hidden="true" /></button></form></Line>)}
      </section>
    </>
  );
}

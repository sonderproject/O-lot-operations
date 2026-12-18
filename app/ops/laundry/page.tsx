import { Shirt, WashingMachine, PackageCheck, History, Trash2, Undo2 } from "lucide-react";
import { canHandoff, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import PageHead from "@/components/ui/PageHead";
import SectionHead from "@/components/ui/SectionHead";
import FilterList from "@/components/ops/FilterList";
import ClientPicker from "@/components/ops/ClientPicker";
import { byTent } from "@/lib/ops/wellness";
import { addLaundry, removeLaundry, setLaundry } from "@/lib/ops/rounds-actions";

// Laundry log (owner, 2026-12-18), following the org's reset doc: drop-off 3:00–3:15 pm (name on the
// bag, max 15 items), washed in the evening, handed out the next day. Laundry still in the trailer
// after 3 days is flagged so staff tell their lead. Everyone logs and moves bags along.

const TZ = "America/Los_Angeles";
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
type Bag = { id: string; client_name: string; uid: string; tent_code: string; items: number | null; note: string; status: "dropped" | "washed" | "returned"; dropped_at: string; washed_at: string | null; returned_at: string | null; dropped_by: string | null; returned_by: string | null };

export default async function LaundryPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const sp = await searchParams;
  const me = await requireUser();
  const sb = await supabase();
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const [{ data: open }, { data: back }, { data: people }, { data: tents }, { data: profs }] = await Promise.all([
    sb.from("laundry").select("*").neq("status", "returned").order("dropped_at").limit(500),
    sb.from("laundry").select("*").eq("status", "returned").gte("returned_at", weekAgo).order("returned_at", { ascending: false }).limit(300),
    sb.from("participants").select("id,full_name,uid,tent_id").eq("active", true),
    sb.from("tents").select("id,code"),
    sb.from("profiles").select("id,full_name"),
  ]);
  const tentCode = new Map((tents ?? []).map((t) => [t.id, t.code]));
  const roster = (people ?? []).map((p) => ({ id: p.id, name: p.full_name, uid: p.uid ?? "", tent: tentCode.get(p.tent_id ?? "") ?? "" }))
    .sort((a, b) => byTent(a.tent, b.tent) || a.name.localeCompare(b.name));
  const who = new Map((profs ?? []).map((p) => [p.id, p.full_name as string]));
  const bags = (open ?? []) as Bag[];
  const dropped = bags.filter((b) => b.status === "dropped");
  const washed = bags.filter((b) => b.status === "washed");
  const days = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  const old = bags.filter((b) => days(b.dropped_at) >= 3).length;
  const lead = canHandoff(me);

  const Row = ({ b, children }: { b: Bag; children?: React.ReactNode }) => (
    <div className="li row" style={{ alignItems: "flex-start" }}>
      <span className="tentcode">{b.tent_code || "—"}</span>
      <div className="grow stack" style={{ gap: 2 }}>
        <b>{b.client_name}{b.uid ? <span className="muted"> · {b.uid}</span> : null}</b>
        <span className="muted">
          Dropped off {when(b.dropped_at)}{b.items ? ` · ${b.items} items` : ""}{b.note ? ` · ${b.note}` : ""}
          {b.status === "returned" && b.returned_at ? ` · Handed out ${when(b.returned_at)} by ${who.get(b.returned_by ?? "") || "staff"}` : ""}
        </span>
        {b.status !== "returned" && days(b.dropped_at) >= 3 && <span className="tag urgent" style={{ alignSelf: "flex-start" }}>{days(b.dropped_at)} days in the trailer: tell your lead</span>}
      </div>
      {children}
      {lead && <form action={removeLaundry.bind(null, b.id)}><button className="btn small" aria-label="Remove this entry"><Trash2 size={14} aria-hidden="true" /></button></form>}
    </div>
  );

  return (
    <>
      <PageHead icon={Shirt} area="shelter" eyebrow={`${dropped.length} to wash · ${washed.length} to hand out${old ? ` · ${old} over 3 days` : ""}`} title="Laundry"
        sub="Log each bag at drop-off (3:00–3:15 pm, max 15 items), then tap Washed and Handed out." />

      <section className="card">
        <SectionHead icon={Shirt} tone="forest" title="Log a drop-off" />
        {sp.ok && <div className="flag" role="status">Drop-off logged.</div>}
        <form key={sp.ok ?? "new"} action={addLaundry} className="stack" style={{ gap: 10 }}>
          <div className="stack" style={{ gap: 4 }}><b style={{ fontSize: ".9rem" }}>Client</b><ClientPicker roster={roster} /></div>
          <div className="row" style={{ gap: 10, alignItems: "flex-end" }}>
            <label className="stack" style={{ gap: 4, width: 110 }}><b style={{ fontSize: ".9rem" }}>Items</b><input className="input" name="items" type="number" inputMode="numeric" min={1} max={50} placeholder="Max 15" /></label>
            <label className="stack grow" style={{ gap: 4 }}><b style={{ fontSize: ".9rem" }}>Note (optional)</b><input className="input" name="note" maxLength={300} placeholder="e.g. blue bag" /></label>
          </div>
          <button className="btn primary">Log drop-off</button>
        </form>
      </section>

      <FilterList placeholder="Search name, UID or bed" rows=".card.list > .li" groups="section.card.list" />

      <section className="card list">
        <SectionHead icon={WashingMachine} tone="teal" title={`To wash (${dropped.length})`} />
        {dropped.length === 0 && <p className="muted li">Nothing waiting to wash.</p>}
        {dropped.map((b) => <Row key={b.id} b={b}><form action={setLaundry.bind(null, b.id, "washed")}><button className="btn small primary">Washed</button></form></Row>)}
      </section>

      <section className="card list">
        <SectionHead icon={PackageCheck} tone="orange" title={`Ready to hand out (${washed.length})`} />
        {washed.length === 0 && <p className="muted li">Nothing waiting to hand out.</p>}
        {washed.map((b) => (
          <Row key={b.id} b={b}>
            <form action={setLaundry.bind(null, b.id, "dropped")}><button className="btn small" aria-label="Not washed yet"><Undo2 size={14} aria-hidden="true" /></button></form>
            <form action={setLaundry.bind(null, b.id, "returned")}><button className="btn small primary">Handed out</button></form>
          </Row>
        ))}
      </section>

      <section className="card list">
        <SectionHead icon={History} tone="new" title={`Handed out, last 7 days (${(back ?? []).length})`} />
        {(back ?? []).length === 0 && <p className="muted li">None yet.</p>}
        {((back ?? []) as Bag[]).map((b) => <Row key={b.id} b={b}><form action={setLaundry.bind(null, b.id, "washed")}><button className="btn small" aria-label="Not handed out yet"><Undo2 size={14} aria-hidden="true" /></button></form></Row>)}
      </section>
    </>
  );
}

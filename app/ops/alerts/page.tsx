import Link from "next/link";
import { notFound } from "next/navigation";
import { BellRing, CircleCheck, PackageSearch, Truck, Undo2 } from "lucide-react";
import { canHandoff, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import PageHead from "@/components/ui/PageHead";
import SectionHead from "@/components/ui/SectionHead";
import { markOrdered } from "@/lib/ops/supply-actions";

// Alerts (owner, 2026-12-18): Leads and Admins only. Supplies staff marked Low or Out show here,
// Out first. "Ordered" moves one to "Ordered, waiting"; staff marking the item Good clears it.

const TZ = "America/Los_Angeles";
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const GROUP: Record<string, string> = { staff: "Staff items", maintenance: "Maintenance items", client: "Client items", participant: "Participant supplies", operational: "Operational supplies" };
type Item = { id: string; name: string; kind: string; status: "low" | "out"; status_at: string | null; updated_by: string | null; ordered_at: string | null; ordered_by: string | null; note: string };

export default async function AlertsPage() {
  const me = await requireUser();
  if (!canHandoff(me)) notFound();
  const sb = await supabase();
  const [{ data: rows }, { data: people }] = await Promise.all([
    sb.from("supplies").select("id,name,kind,status,status_at,updated_by,ordered_at,ordered_by,note").eq("active", true).neq("status", "good"),
    sb.from("profiles").select("id,full_name"),
  ]);
  const who = new Map((people ?? []).map((p) => [p.id, (p.full_name as string) || "staff"]));
  const items = ((rows ?? []) as Item[]).sort((a, b) => (a.status === b.status ? (a.status_at ?? "").localeCompare(b.status_at ?? "") : a.status === "out" ? -1 : 1));
  const open = items.filter((i) => !i.ordered_at);
  const ordered = items.filter((i) => i.ordered_at);

  const Row = ({ i, children }: { i: Item; children: React.ReactNode }) => (
    <div className="li row" style={{ alignItems: "flex-start" }}>
      <span className={`tag ${i.status === "out" ? "urgent" : "warn"}`}>{i.status === "out" ? "Out" : "Low"}</span>
      <div className="grow stack" style={{ gap: 2 }}>
        <b>{i.name}</b>
        <span className="muted" style={{ fontSize: ".85rem" }}>
          {GROUP[i.kind] ?? i.kind}{i.status_at ? ` · marked ${when(i.status_at)} by ${who.get(i.updated_by ?? "") ?? "staff"}` : ""}
          {i.ordered_at ? ` · ordered ${when(i.ordered_at)} by ${who.get(i.ordered_by ?? "") ?? "staff"}` : ""}
        </span>
        {i.note && <span className="muted" style={{ fontSize: ".85rem" }}>{i.note}</span>}
      </div>
      {children}
    </div>
  );

  return (
    <>
      <PageHead icon={BellRing} area="daily" eyebrow={open.length ? `${open.length} need attention` : "All clear"} title="Alerts"
        sub="Supplies staff marked Low or Out. Tap Ordered once it's on the way; it clears when staff mark it Good." />

      <section className="card list">
        <SectionHead icon={PackageSearch} tone="warn" title={`Supplies to order (${open.length})`} />
        {open.length === 0 && <p className="muted li" style={{ margin: 0 }}><CircleCheck size={16} aria-hidden="true" /> Nothing to order right now.</p>}
        {open.map((i) => (
          <Row key={i.id} i={i}>
            <form action={markOrdered.bind(null, i.id, true)}><button className="btn small primary">Ordered</button></form>
          </Row>
        ))}
      </section>

      {ordered.length > 0 && (
        <section className="card list">
          <SectionHead icon={Truck} tone="teal" title={`Ordered, waiting (${ordered.length})`} />
          {ordered.map((i) => (
            <Row key={i.id} i={i}>
              <form action={markOrdered.bind(null, i.id, false)}><button className="btn small" aria-label={`${i.name}: not ordered yet`}><Undo2 size={14} aria-hidden="true" /></button></form>
            </Row>
          ))}
        </section>
      )}

      <p className="muted" style={{ margin: 0 }}>Staff change supplies on the <Link href="/ops/supplies">Supplies</Link> page.</p>
    </>
  );
}

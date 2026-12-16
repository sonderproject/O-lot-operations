import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { loadTents } from "@/lib/ops/tents";
import { shelterNow } from "@/lib/ops/time";
import { tentRow } from "@/lib/ops/wellness";
import ExportLinks from "@/components/ops/ExportLinks";

// Links carry tent ids only, never names (client info stays out of URLs).
export default async function Tents({ searchParams }: { searchParams: Promise<{ site?: string; row?: string; show?: string }> }) {
  const me = await requireUser();
  const sp = await searchParams;
  const sb = await supabase();
  const { data: siteRows } = await sb.from("sites").select("code,name,active").order("sort");
  const sites = siteRows ?? [];
  const site = sites.find((s) => s.code === sp.site)?.code ?? sites.find((s) => s.active)?.code ?? "S2";
  const { tents, inTent, streak } = await loadTents(sb, shelterNow().day, site);
  const open = tents.filter((t) => t.status === "open");
  const occupied = open.filter((t) => inTent.get(t.id)?.length).length;
  const people = open.reduce((n, t) => n + (inTent.get(t.id)?.length ?? 0), 0);
  const rows = [...new Set(tents.map((t) => tentRow(t.code)))];
  const show = sp.show === "vacant" || sp.show === "offline" ? sp.show : "all";
  const list = tents.filter((t) => (!sp.row || tentRow(t.code) === sp.row)
    && (show === "all" || (show === "offline" ? t.status === "offline" : t.status === "open" && !inTent.get(t.id)?.length)));
  const href = (o: { site?: string; row?: string; show?: string }) => {
    const q = new URLSearchParams({ site: o.site ?? site });
    const r = o.row ?? sp.row; if (r) q.set("row", r);
    const s = o.show ?? show; if (s !== "all") q.set("show", s);
    return `/ops/tents?${q}`;
  };

  return (
    <>
      <h1 className="page-title">Tents</h1>
      <section className="card stack">
        <div className="row" role="group" aria-label="Site">
          {sites.map((s) => <Link key={s.code} className={`btn small${s.code === site ? " primary" : ""}`} href={`/ops/tents?site=${s.code}`}>{s.name}</Link>)}
        </div>
        <div className="stats">
          <div><b>{people}</b><span>people</span></div>
          <div><b>{occupied}</b><span>occupied</span></div>
          <div><b>{open.length - occupied}</b><span>vacant</span></div>
          <div><b>{tents.length - open.length}</b><span>offline</span></div>
        </div>
        <div className="row" role="group" aria-label="Show">
          {(["all", "vacant", "offline"] as const).map((s) => <Link key={s} className={`btn small${show === s ? " primary" : ""}`} href={href({ show: s })}>{s === "all" ? "All" : s === "vacant" ? "Vacant" : "Offline"}</Link>)}
        </div>
        {rows.length > 1 && <div className="row" style={{ gap: 4 }} role="group" aria-label="Row">
          <Link className={`btn small${!sp.row ? " primary" : ""}`} href={href({ row: "" })}>All rows</Link>
          {rows.map((r) => <Link key={r} className={`btn small${sp.row === r ? " primary" : ""}`} href={href({ row: r })}>{r}</Link>)}
        </div>}
        <div className="row" style={{ fontSize: ".85rem" }}>
          <Link href={`/ops/tents/map?site=${site}`}>Site map</Link>
          <Link href={`/ops/wellness?site=${site}`}>Start wellness check</Link>
          <Link href={`/ops/forms/roster?site=${site}`}>Print roster</Link>
        </div>
        <ExportLinks list="roster" label="Export roster" />
      </section>

      <section className="card list">
        {list.length === 0 && <p className="muted">No tents match.</p>}
        {list.map((t) => {
          const ps = inTent.get(t.id) ?? [];
          return (
            <Link key={t.id} href={`/ops/tents/${t.id}`} className="li row tentli">
              <span className="tentcode">{t.code}</span>
              <span className="grow">
                {t.status === "offline" ? <span className="tag">Offline</span>
                  : ps.length === 0 ? <span className="tag ok">Vacant</span>
                  : ps.map((p) => {
                    const s = streak(p.id).streak;
                    return <span key={p.id} style={{ display: "block" }}>{p.full_name}<span className="muted" style={{ fontSize: ".8rem" }}>{p.uid ? ` · ${p.uid}` : " · no UID"}</span>
                      {s >= 3 ? <span className="tag urgent" style={{ marginLeft: 6 }}>{s} missed</span> : s === 2 ? <span className="tag warn" style={{ marginLeft: 6 }}>2 missed</span> : null}</span>;
                  })}
                {!!t.animals && <span className="muted" style={{ display: "block", fontSize: ".8rem" }}>{t.animals} animal{t.animals > 1 ? "s" : ""}</span>}
                {t.note && <span className="muted" style={{ display: "block", fontSize: ".8rem" }}>{t.note}</span>}
              </span>
            </Link>
          );
        })}
      </section>
      {me.role === "staff" && <p className="muted" style={{ fontSize: ".85rem" }}>Anyone can move people in, move them to another tent or fix a name or UID. Exits are done by a Lead or Admin.</p>}
    </>
  );
}

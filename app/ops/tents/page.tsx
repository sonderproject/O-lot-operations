import Link from "next/link";
import FilterList from "@/components/ops/FilterList";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { loadTents } from "@/lib/ops/tents";
import { shelterNow } from "@/lib/ops/time";
import { tentRow } from "@/lib/ops/wellness";
import ExportLinks from "@/components/ops/ExportLinks";
import TentSummary from "@/components/ops/TentSummary";
import { tentCounts, tentState } from "@/lib/ops/tent-state";

// Links carry tent ids only, never names (client info stays out of URLs).
export default async function Tents({ searchParams }: { searchParams: Promise<{ site?: string; row?: string; show?: string }> }) {
  const me = await requireUser();
  const sp = await searchParams;
  const sb = await supabase();
  const { data: siteRows } = await sb.from("sites").select("code,name,active").order("sort");
  const sites = siteRows ?? [];
  const site = sites.find((s) => s.code === sp.site)?.code ?? sites.find((s) => s.active)?.code ?? "S2";
  const { tents, inTent, streak } = await loadTents(sb, shelterNow().day, site);
  const n = (id: string) => inTent.get(id)?.length ?? 0;
  const counts = tentCounts(tents, (i) => n(tents[i].id));
  const rows = [...new Set(tents.map((t) => tentRow(t.code)))];
  const SHOWS = ["all", "vacant", "cleanout", "replacement", "offline"] as const;
  type Show = (typeof SHOWS)[number];
  const show: Show = SHOWS.includes(sp.show as Show) ? (sp.show as Show) : "all";
  const fits = (t: (typeof tents)[number]) => {
    const s = tentState(t, n(t.id));
    return show === "all" || (show === "vacant" ? s === "ready" : show === "cleanout" ? !!t.needs_cleanout
      : show === "replacement" ? !!t.needs_replacement : t.status === "offline" && s !== "occupied");
  };
  const list = tents.filter((t) => (!sp.row || tentRow(t.code) === sp.row) && fits(t));
  const LABEL: Record<Show, string> = { all: "All", vacant: "Ready", cleanout: "Clean-out", replacement: "Replacement", offline: "Offline" };
  const href = (o: { site?: string; row?: string; show?: string }) => {
    const q = new URLSearchParams({ site: o.site ?? site });
    const r = o.row ?? sp.row; if (r) q.set("row", r);
    const s = o.show ?? show; if (s !== "all") q.set("show", s);
    return `/ops/tents?${q}`;
  };

  return (
    <>
      <h1 className="page-title">Roster</h1>
      <section className="card stack">
        <div className="row" role="group" aria-label="Site">
          {sites.map((s) => <Link key={s.code} className={`btn small${s.code === site ? " primary" : ""}`} href={`/ops/tents?site=${s.code}`}>{s.name}</Link>)}
        </div>
        <TentSummary site={site} c={counts} />
        <Link className="btn primary" href={`/ops/tents/intake?site=${site}`}>New intake</Link>
        <div className="row" role="group" aria-label="Show">
          {SHOWS.map((s) => <Link key={s} className={`btn small${show === s ? " primary" : ""}`} href={href({ show: s })}>{LABEL[s]}</Link>)}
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

      <FilterList rows=".tentli" placeholder="Search tent, name or UID" />
      <div className="legend" style={{ justifyContent: "flex-start" }}><span><i className="sw hl-offline" /> Offline</span><span><i className="sw hl-cleanout" /> Needs clean-out</span></div>
      <section className="card list">
        {list.length === 0 && <p className="muted">No tents match.</p>}
        {list.map((t) => {
          const ps = inTent.get(t.id) ?? [];
          return (
            <Link key={t.id} href={`/ops/tents/${t.id}`} className={`li row tentli${t.needs_cleanout ? " hl-cleanout" : t.status === "offline" ? " hl-offline" : ""}`}>
              <span className="tentcode">{t.code}</span>
              <span className="grow">
                {t.needs_cleanout && <span className="tag warn" style={{ marginRight: 4 }}>Needs clean-out</span>}
                {t.needs_replacement && <span className="tag warn" style={{ marginRight: 4 }}>Needs replacement</span>}
                {ps.length === 0 ? (t.status === "offline" ? <span className="tag">Offline</span>
                  : t.needs_cleanout || t.needs_replacement ? null : <span className="tag ok">Ready for intake</span>)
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
      {me.role !== "admin" && <p className="muted" style={{ fontSize: ".85rem" }}>Anyone can move people in, move them to another tent or fix a name or UID. Exits are done by an Admin.</p>}
    </>
  );
}

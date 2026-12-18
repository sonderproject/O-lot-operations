import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { shelterNow } from "@/lib/ops/time";
import { PERIODS, SOURCES, groups, headline, periodRange, usDay, type ImpactCounts } from "@/lib/ops/impact";
import PageHead from "@/components/ui/PageHead";
import SectionHead from "@/components/ui/SectionHead";
import { Award, BedDouble, FileDown, HeartHandshake, HousePlus, ListChecks, Sparkles } from "lucide-react";

// Impact (owner, 2026-12-18): the team's work in numbers, to motivate and to show leadership and the
// city. Everyone signed in sees it; Admin exports it. Dates in the link are fine (no client data).
const ICON = { services: HeartHandshake, cm: HousePlus, beds: BedDouble, daily: ListChecks } as const;
const TONE = { services: "teal", cm: "forest", beds: "orange", daily: "new" } as const;

export default async function Impact({ searchParams }: { searchParams: Promise<{ p?: string; from?: string; to?: string }> }) {
  const me = await requireUser();
  const sp = await searchParams;
  const today = shelterNow().day;
  const r = periodRange(today, sp.p, sp.from, sp.to);
  const sb = await supabase();
  const [{ data, error }, { data: snaps }, { data: sites }] = await Promise.all([
    sb.rpc("impact_counts", { p_from: r.from, p_to: r.to }),
    sb.from("bed_snapshots").select("day,site_code,total,occupied,ready,offline,cleanout,replacement,people").gte("day", r.from).lte("day", r.to).order("day", { ascending: false }).limit(800),
    sb.from("sites").select("code,name").order("sort"),
  ]);
  const c = data as ImpactCounts | null;
  const q = new URLSearchParams({ from: r.from, to: r.to }).toString();
  const siteName = new Map((sites ?? []).map((s) => [s.code, s.name]));
  const days = [...new Set((snaps ?? []).map((s) => s.day))];
  return (
    <>
      <PageHead icon={Award} area="daily" eyebrow={`${r.label} · ${usDay(r.from)} – ${usDay(r.to)}`} title="Impact"
        sub="The good work the team does, in numbers. Use it in meetings and reports.">
        {me.role === "admin" && <>
          <a className="btn small" href={`/ops/export?list=impact&format=pdf&${q}`}><FileDown size={15} /> PDF</a>
          <a className="btn small" href={`/ops/export?list=impact&format=xlsx&${q}`}><FileDown size={15} /> Excel</a>
        </>}
      </PageHead>
      <nav className="row" aria-label="Period" style={{ flexWrap: "wrap", gap: 6 }}>
        {PERIODS.map((p) => <Link key={p.key} className={`btn small${r.key === p.key ? " primary" : ""}`} href={`/ops/impact?p=${p.key}`}>{p.label}</Link>)}
      </nav>
      <form className="row" action="/ops/impact" style={{ flexWrap: "wrap", gap: 6 }}>
        <input type="hidden" name="p" value="custom" />
        <label className="row" style={{ gap: 6 }}>From<input className="input" type="date" name="from" defaultValue={r.from} max={today} required /></label>
        <label className="row" style={{ gap: 6 }}>To<input className="input" type="date" name="to" defaultValue={r.to} max={today} required /></label>
        <button className="btn small">Show</button>
      </form>
      {error || !c ? <div className="err">Couldn&apos;t load the numbers. Try again.</div> : <>
        <section className="card tone tone-teal">
          <SectionHead icon={Sparkles} tone="teal" title="Highlights" />
          {headline(c).length ? <div className="kpis">{headline(c).map((l) => (
            <div key={l.label} className="kpi" title={l.note}><b>{l.n.toLocaleString("en-US")}</b><span>{l.label}</span></div>
          ))}</div> : <p className="muted" style={{ margin: 0 }}>Pick a longer period to see the work recorded.</p>}
        </section>
        {groups(c).map((g) => (
          <section key={g.key} className={`card list tone tone-${g.key === "services" ? "teal" : g.key === "cm" ? "forest" : g.key === "beds" ? "orange" : "plum"}`}>
            <SectionHead icon={ICON[g.key as keyof typeof ICON]} tone={TONE[g.key as keyof typeof TONE]} title={g.title} />
            <p className="muted" style={{ margin: 0 }}>{g.lead}</p>
            {g.lines.map((l) => (
              <div key={l.label + (l.note ?? "")} className={`li row impline${l.note === "category" ? " sub" : ""}`}>
                <span className="grow">{l.label}{l.note && l.note !== "category" && <span className="muted" style={{ display: "block", fontSize: ".85rem" }}>{l.note}</span>}</span>
                <b className="impn">{l.n.toLocaleString("en-US")}</b>
              </div>
            ))}
          </section>
        ))}
      </>}
      <section className="card list tone tone-navy" id="beds">
        <SectionHead icon={BedDouble} tone="teal" title="Daily bed report">
          <a className="btn small" href={`/ops/export?list=beds&format=pdf&${q}`}>PDF</a>
          <a className="btn small" href={`/ops/export?list=beds&format=xlsx&${q}`}>Excel</a>
        </SectionHead>
        <p className="muted" style={{ margin: 0 }}>Beds filled, available and offline per site, as counted at the end of each day. Counting started Dec 18, 2026.</p>
        {days.length ? <div className="tablewrap"><table className="bedtable">
          <thead><tr><th>Day</th><th>Site</th><th>Filled</th><th>Available</th><th>Offline</th><th>Clean-out</th><th>Replace</th><th>People</th></tr></thead>
          <tbody>{(snaps ?? []).slice(0, 124).map((s) => (
            <tr key={s.day + s.site_code}><td>{usDay(s.day)}</td><td>{siteName.get(s.site_code) ?? s.site_code}</td><td>{s.occupied}</td><td>{s.ready}</td><td>{s.offline}</td><td>{s.cleanout}</td><td>{s.replacement}</td><td>{s.people}</td></tr>
          ))}</tbody>
        </table></div> : <p className="muted" style={{ margin: 0 }}>No days counted in this period yet.</p>}
      </section>
      <details className="card">
        <summary className="muted">Where these numbers come from</summary>
        <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>{SOURCES.map((s) => <li key={s}>{s}</li>)}</ul>
      </details>
    </>
  );
}

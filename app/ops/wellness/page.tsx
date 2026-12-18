import Link from "next/link";
import FilterList from "@/components/ops/FilterList";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { loadTents } from "@/lib/ops/tents";
import { addDays, dayLabel, isDay, shelterNow } from "@/lib/ops/time";
import { ROUNDS, ROUND_LABEL, ROUND_SHORT, currentRound, isRound, tentRow, type Round } from "@/lib/ops/wellness";
import WellnessBoard, { type WRow } from "@/components/ops/WellnessBoard";

// Everyone signed in does the round. One tap per person: Here / Not here / Locked.
export default async function Wellness({ searchParams }: { searchParams: Promise<{ site?: string; round?: string; day?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const clock = shelterNow();
  const day = isDay(sp.day) && (sp.day === clock.day || sp.day === addDays(clock.day, -1)) ? sp.day : clock.day;
  const round: Round = isRound(sp.round) ? sp.round : currentRound(clock.minutes);
  const sb = await supabase();
  const { data: siteRows } = await sb.from("sites").select("code,name,active").order("sort");
  const sites = (siteRows ?? []).filter((s) => s.active);
  const site = sites.find((s) => s.code === sp.site)?.code ?? sites[0]?.code ?? "S2";
  const [{ tents, inTent, streak }, { data: today }] = await Promise.all([
    loadTents(sb, clock.day, site),
    sb.from("wellness_checks").select("participant_id,status,note").eq("day", day).eq("round", round),
  ]);
  const done = new Map((today ?? []).map((c) => [c.participant_id, c]));
  const rows = tents.filter((t) => t.status === "open").flatMap((t) => (inTent.get(t.id) ?? []).map((p) => ({ t, p })));
  const groups = [...new Set(rows.map((r) => tentRow(r.t.code)))];
  const href = (o: { site?: string; round?: string; day?: string }) => `/ops/wellness?site=${o.site ?? site}&round=${o.round ?? round}&day=${o.day ?? day}`;

  return (
    <>
      <div>
        <div className="eyebrow">{dayLabel(day, { weekday: "long", month: "long", day: "numeric" })}</div>
        <h1 className="page-title">Wellness check</h1>
      </div>
      <section className="card stack no-print">
        <div className="row" role="group" aria-label="Site">
          {sites.map((s) => <Link key={s.code} className={`btn small${s.code === site ? " primary" : ""}`} href={href({ site: s.code })}>{s.name}</Link>)}
        </div>
        <div className="row" role="group" aria-label="Round">
          {ROUNDS.map((r) => <Link key={r} className={`btn small${r === round ? " primary" : ""}`} href={href({ round: r })}>{ROUND_SHORT[r]}</Link>)}
          <span className="grow" />
          {day === clock.day
            ? <Link className="btn small" href={href({ day: addDays(clock.day, -1) })}>Yesterday</Link>
            : <Link className="btn small" href={href({ day: clock.day })}>Back to today</Link>}
        </div>
        <b>{ROUND_LABEL[round]}</b>
        {groups.length > 1 && <nav className="row" aria-label="Jump to row" style={{ gap: 4 }}>
          {groups.map((g) => <a key={g} className="btn small" href={`#row-${g}`}>{g}</a>)}
        </nav>}
        <Link href={`/ops/forms/roster?site=${site}&round=${round}`} className="muted" style={{ fontSize: ".85rem" }}>Print this roster</Link>
      </section>

      <FilterList rows=".wrow" groups="section.wgroup" placeholder="Search name, UID or tent" />
      {rows.length === 0 && <p className="muted">No one is housed at this site right now. Tents are on the <Link href={`/ops/tents?site=${site}`}>Roster</Link>.</p>}
      <WellnessBoard key={`${site}-${day}-${round}`} day={day} round={round} rows={rows.map(({ t, p }) => {
        const c = done.get(p.id);
        return { pid: p.id, tent: t.code, group: tentRow(t.code), name: p.full_name, uid: p.uid, streak: streak(p.id).streak, status: (c?.status as WRow["status"]) ?? null, note: c?.note ?? "" };
      })} />
      <details className="card no-print">
        <summary>Where do the checks go?</summary>
        <ul className="checks muted" style={{ fontSize: ".9rem", marginTop: 8 }}>
          <li>Each tap saves right away with who checked and the time.</li>
          <li>&quot;Not here&quot; twice in a row flags the person (Today, Roster, Map dot). Three or more alerts Leads and Admins to follow up. &quot;Here&quot; resets it; &quot;Locked&quot; doesn&apos;t count either way.</li>
          <li>The counts go into Today, the shift handoff for Teams, and the client&apos;s tent page.</li>
          <li>The full history (last 30 days) downloads as Excel or PDF: <Link href="/ops/export?list=wellness&format=xlsx">Excel</Link> · <Link href="/ops/export?list=wellness&format=pdf">PDF</Link>.</li>
        </ul>
      </details>
    </>
  );
}

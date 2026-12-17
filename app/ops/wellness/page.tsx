import Link from "next/link";
import FilterList from "@/components/ops/FilterList";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { loadTents } from "@/lib/ops/tents";
import { addDays, dayLabel, isDay, shelterNow } from "@/lib/ops/time";
import { ROUNDS, ROUND_LABEL, ROUND_SHORT, currentRound, isRound, tentRow, type Round } from "@/lib/ops/wellness";
import { saveCheck, saveCheckNote } from "@/lib/ops/wellness-actions";
import WellnessRow from "@/components/ops/WellnessRow";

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
  const checked = rows.filter((r) => done.has(r.p.id)).length;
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
        <div className="row">
          <b className="grow">{ROUND_LABEL[round]}</b>
          <span className={`tag ${checked === rows.length && rows.length ? "ok" : "warn"}`}>{checked} of {rows.length} checked</span>
        </div>
        {groups.length > 1 && <nav className="row" aria-label="Jump to row" style={{ gap: 4 }}>
          {groups.map((g) => <a key={g} className="btn small" href={`#row-${g}`}>{g}</a>)}
        </nav>}
        <Link href={`/ops/forms/roster?site=${site}&round=${round}`} className="muted" style={{ fontSize: ".85rem" }}>Print this roster</Link>
      </section>

      <FilterList rows=".wrow" groups="section.card.list" placeholder="Search name, UID or tent" />
      {rows.length === 0 && <p className="muted">No one is housed at this site right now. Tents are on the <Link href={`/ops/tents?site=${site}`}>Roster</Link>.</p>}
      {groups.map((g) => (
        <section key={g} id={`row-${g}`} className="card list" style={{ scrollMarginTop: 70 }}>
          <h2 className="section-title">Row {g}</h2>
          {rows.filter((r) => tentRow(r.t.code) === g).map(({ t, p }) => {
            const c = done.get(p.id);
            return (
              <WellnessRow key={`${p.id}-${day}-${round}`} tent={t.code} name={p.full_name} uid={p.uid} streak={streak(p.id).streak}
                initial={(c?.status as "present") ?? null} initialNote={c?.note ?? ""}
                save={saveCheck.bind(null, p.id, day, round)} saveNote={saveCheckNote.bind(null, p.id, day, round)} />
            );
          })}
        </section>
      ))}
    </>
  );
}

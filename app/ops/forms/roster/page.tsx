import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { loadTents } from "@/lib/ops/tents";
import { dayLabel, shelterNow } from "@/lib/ops/time";
import { ROUND_LABEL, currentRound, isRound } from "@/lib/ops/wellness";
import PrintButton from "@/components/ops/PrintButton";

// Printable sheet in the layout of the org's "Wellness checks Tier II / Tier V" form.
export default async function RosterPrint({ searchParams }: { searchParams: Promise<{ site?: string; round?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const clock = shelterNow();
  const round = isRound(sp.round) ? sp.round : currentRound(clock.minutes);
  const sb = await supabase();
  const { data: siteRows } = await sb.from("sites").select("code,name,active").order("sort");
  const site = (siteRows ?? []).find((s) => s.code === sp.site) ?? (siteRows ?? []).find((s) => s.active);
  const { tents, inTent } = await loadTents(sb, clock.day, site?.code ?? "S2");
  const rows = tents.filter((t) => t.status === "open").flatMap((t) => {
    const ps = inTent.get(t.id) ?? [];
    return ps.length ? ps.map((p) => ({ key: p.id, tent: t.code, name: p.full_name })) : [{ key: t.id, tent: t.code, name: "Vacant" }];
  });
  return (
    <>
      <div className="row no-print">
        <Link className="btn small" href="/ops/forms">‹ Forms</Link>
        <span className="grow" />
        <PrintButton />
      </div>
      <div className="sheet">
        <h1 className="sheet-title">Wellness checks: {site?.name ?? ""}</h1>
        <table className="sheet-head"><tbody><tr>
          <td><b>Date:</b> {dayLabel(clock.day, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</td>
          <td><b>Shift:</b> {ROUND_LABEL[round]}</td>
        </tr><tr>
          <td><b>Staff Member:</b></td>
          <td><b>Time:</b></td>
        </tr></tbody></table>
        <table className="sheet-grid">
          <thead><tr><th>Tent</th><th>Participant Name</th><th>Present</th><th>Absent</th><th>Notes</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.key}><td>{r.tent}</td><td>{r.name}</td><td /><td /><td /></tr>
          ))}</tbody>
        </table>
        <p className="muted no-print" style={{ fontSize: ".85rem" }}>{rows.length} lines. Offline tents are left off.</p>
      </div>
    </>
  );
}

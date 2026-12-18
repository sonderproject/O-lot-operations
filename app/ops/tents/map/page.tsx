import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { loadTents } from "@/lib/ops/tents";
import { shelterNow } from "@/lib/ops/time";
import { MAP_LAYOUT } from "@/lib/ops/map-layout";
import { MAP_SHEET } from "@/lib/ops/map-sheet";
import SiteMap, { type MoveTarget, type TentInfo } from "@/components/ops/SiteMap";

// Site map from the roster's Map tab (owner, 2026-12-16). Names only appear after a tap, signed in.
export default async function TentMap({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const sb = await supabase();
  const { data: siteRows } = await sb.from("sites").select("code,name,active").order("sort");
  const sites = (siteRows ?? []).filter((s) => MAP_LAYOUT[s.code]?.length && MAP_SHEET[s.code]);
  const site = sites.find((s) => s.code === sp.site)?.code ?? sites[0]?.code ?? "S2";
  const day = shelterNow().day;
  const [{ tents, inTent, streak }, { data: allTents }, { data: housed }] = await Promise.all([
    loadTents(sb, day, site),
    sb.from("tents").select("id,code,site_code,status,needs_cleanout,needs_replacement"),
    sb.from("participants").select("tent_id").eq("active", true).not("tent_id", "is", null),
  ]);
  // Beds a client can be moved to (any site): open and not flagged, with how many are in each.
  const count = new Map<string, number>();
  for (const p of housed ?? []) count.set(p.tent_id as string, (count.get(p.tent_id as string) ?? 0) + 1);
  const siteName = new Map((siteRows ?? []).map((s) => [s.code, s.name]));
  const targets: MoveTarget[] = (allTents ?? []).filter((t) => t.status === "open" && !t.needs_cleanout && !t.needs_replacement)
    .map((t) => ({ id: t.id, code: t.code, site: siteName.get(t.site_code) ?? t.site_code, n: count.get(t.id) ?? 0 }))
    .sort((a, b) => a.site.localeCompare(b.site) || a.code.localeCompare(b.code, undefined, { numeric: true }));
  const info: Record<string, TentInfo> = {};
  for (const t of tents) info[t.code] = { id: t.id, status: t.status, animals: t.animals ?? 0,
    needs_cleanout: !!t.needs_cleanout, needs_replacement: !!t.needs_replacement,
    people: (inTent.get(t.id) ?? []).map((p) => ({ id: p.id, name: p.full_name, uid: p.uid, streak: streak(p.id).streak })) };
  const date = `${day.slice(5, 7)}/${day.slice(8, 10)}/${day.slice(0, 4)}`; // same as the sheet: MM/DD/YYYY
  return (
    <>
      <div>
        <Link className="eyebrow" href={`/ops/tents?site=${site}`}>‹ Roster</Link>
        <h1 className="page-title">Site map</h1>
      </div>
      <nav className="tabs">
        {sites.map((s) => <Link key={s.code} href={`/ops/tents/map?site=${s.code}`} className={`nav${s.code === site ? " on" : ""}`}>{s.name}</Link>)}
      </nav>
      <SiteMap cells={MAP_LAYOUT[site] ?? []} info={info} sheet={MAP_SHEET[site]} date={date} targets={targets} />
    </>
  );
}

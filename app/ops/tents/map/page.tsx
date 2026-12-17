import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { loadTents } from "@/lib/ops/tents";
import { shelterNow } from "@/lib/ops/time";
import { MAP_LAYOUT } from "@/lib/ops/map-layout";
import SiteMap, { type TentInfo } from "@/components/ops/SiteMap";

// Same titles as the roster's Map tab.
const SHEET_TITLE: Record<string, string> = { S2: "Safe Sleep II", SV: "Safe Sleep V" };

// Site map from the roster's Map tab (owner, 2026-12-16). Names only appear after a tap, signed in.
export default async function TentMap({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const sb = await supabase();
  const { data: siteRows } = await sb.from("sites").select("code,name,active").order("sort");
  const sites = (siteRows ?? []).filter((s) => MAP_LAYOUT[s.code]?.length);
  const site = sites.find((s) => s.code === sp.site)?.code ?? sites[0]?.code ?? "S2";
  const day = shelterNow().day;
  const { tents, inTent, streak } = await loadTents(sb, day, site);
  const info: Record<string, TentInfo> = {};
  for (const t of tents) info[t.code] = { id: t.id, status: t.status, animals: t.animals ?? 0,
    needs_cleanout: !!t.needs_cleanout, needs_replacement: !!t.needs_replacement,
    people: (inTent.get(t.id) ?? []).map((p) => ({ name: p.full_name, uid: p.uid, streak: streak(p.id).streak })) };
  const siteName = sites.find((s) => s.code === site)?.name ?? site;
  const title = SHEET_TITLE[site] ?? siteName;
  const date = new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  return (
    <>
      <div>
        <Link className="eyebrow" href={`/ops/tents?site=${site}`}>‹ Tents</Link>
        <h1 className="page-title">Site map</h1>
      </div>
      <nav className="tabs">
        {sites.map((s) => <Link key={s.code} href={`/ops/tents/map?site=${s.code}`} className={`nav${s.code === site ? " on" : ""}`}>{s.name}</Link>)}
      </nav>
      <SiteMap cells={MAP_LAYOUT[site] ?? []} info={info} title={title} date={date} />
    </>
  );
}

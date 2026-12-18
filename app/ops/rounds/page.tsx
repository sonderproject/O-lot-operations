import { Camera, Footprints, History, Trash2 } from "lucide-react";
import { canHandoff, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import PageHead from "@/components/ui/PageHead";
import SectionHead from "@/components/ui/SectionHead";
import FilterList from "@/components/ops/FilterList";
import RoundForm from "@/components/ops/RoundForm";
import { removeRound } from "@/lib/ops/rounds-actions";
import { notFound } from "next/navigation";
import { ROUNDS_ON } from "@/lib/ops/features";

// Site rounds (owner, 2026-12-18): the 3rd shift's hourly rounds with a photo, and any other round.
// Everyone logs; the last 24 hours are listed newest first with who, when, and the photo.

const TZ = "America/Los_Angeles";
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: TZ, weekday: "short", hour: "numeric", minute: "2-digit" });

export default async function RoundsPage() {
  if (!ROUNDS_ON) notFound(); // switched off (owner, 2026-12-18)
  const me = await requireUser();
  const sb = await supabase();
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const [{ data: sites }, { data: rounds }, { data: people }] = await Promise.all([
    sb.from("sites").select("code,name").eq("active", true).order("sort"),
    sb.from("site_rounds").select("id,site_code,at,status,note,photo_path,done_by").gte("at", since).order("at", { ascending: false }).limit(200),
    sb.from("profiles").select("id,full_name"),
  ]);
  const who = new Map((people ?? []).map((p) => [p.id, p.full_name as string]));
  const siteName = new Map((sites ?? []).map((s) => [s.code, s.name as string]));
  const list = rounds ?? [];
  const last = list[0];
  const mins = last ? Math.round((Date.now() - new Date(last.at).getTime()) / 60000) : null;

  return (
    <>
      <PageHead icon={Footprints} area="shelter" eyebrow={mins === null ? "No rounds in the last 24 hours" : `Last round ${mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${mins % 60} min`} ago`} title="Rounds"
        sub="Walk the site, then log it here with a photo. Hourly on the 3rd shift." />

      <section className="card">
        <SectionHead icon={Camera} tone="forest" title="Log a round" />
        <RoundForm sites={(sites ?? []).map((s) => ({ code: s.code, name: s.name }))} defaultSite={(sites ?? [])[0]?.code ?? "S2"} />
      </section>

      <section className="card list" id="rounds">
        <SectionHead icon={History} tone="teal" title={`Last 24 hours (${list.length})`} />
        {list.length > 3 && <FilterList target="rounds" rows=".li" placeholder="Search rounds, notes or staff" />}
        {list.length === 0 && <p className="muted li">No rounds logged yet.</p>}
        {list.map((r) => (
          <div key={r.id} className="li row" style={{ alignItems: "flex-start" }}>
            <span className={`tag ${r.status === "clear" ? "ok" : "warn"}`}>{r.status === "clear" ? "All clear" : "Report"}</span>
            <div className="grow stack" style={{ gap: 2 }}>
              <b>{when(r.at)} · {siteName.get(r.site_code) ?? r.site_code}</b>
              {r.note && <span>{r.note}</span>}
              <span className="muted">{who.get(r.done_by ?? "") || "Staff"}</span>
            </div>
            {r.photo_path && <a className="btn small" href={`/ops/rounds/photo/${r.id}`} target="_blank" rel="noopener"><Camera size={14} aria-hidden="true" /> Photo</a>}
            {(canHandoff(me) || r.done_by === me.id) && (
              <form action={removeRound.bind(null, r.id)}><button className="btn small" aria-label="Remove this round"><Trash2 size={14} aria-hidden="true" /></button></form>
            )}
          </div>
        ))}
      </section>
    </>
  );
}

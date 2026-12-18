import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { loadTents } from "@/lib/ops/tents";
import { shelterNow } from "@/lib/ops/time";
import { isReady } from "@/lib/ops/tent-state";

// New intake (owner, 2026-12-17): pick a tent that's ready (open, empty, no clean-out or replacement
// flag), then name + Clarity UID. Everyone signed in can do intakes. Counts, map and rosters update from this.

const text = (fd: FormData, k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);

async function intake(site: string, fd: FormData) {
  "use server";
  const me = await requireUser();
  const tentId = text(fd, "tent", 40), full_name = text(fd, "full_name", 120), uid = text(fd, "uid", 40);
  const again = (e: string): never => redirect(`/ops/tents/intake?site=${site}&err=${e}`);
  if (!/^[0-9a-f-]{36}$/.test(tentId)) again("tent");
  if (!full_name) again("name");
  const sb = await supabase();
  const { data: t } = await sb.from("tents").select("id,status,needs_cleanout,needs_replacement").eq("id", tentId).maybeSingle();
  const { count } = await sb.from("participants").select("id", { count: "exact", head: true }).eq("tent_id", tentId).eq("active", true);
  if (!t || !isReady(t, count ?? 0)) again("taken");
  const { error } = await sb.from("participants").insert({ full_name, uid, tent_id: tentId, created_by: me.id });
  if (error) again(error.code === "23505" ? "uid" : error.hint === "tent_not_ready" ? "taken" : "save");
  revalidatePath("/ops", "layout");
  redirect(`/ops/tents/${tentId}?ok=in`);
}

const MSG: Record<string, string> = {
  tent: "Pick a bed.", name: "Enter the person's full name.", uid: "That UID is already on someone in a bed.",
  taken: "That bed isn't ready any more. Pick another one.", save: "Couldn't save. Try again.",
};

export default async function NewIntake({ searchParams }: { searchParams: Promise<{ site?: string; err?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const sb = await supabase();
  const { data: siteRows } = await sb.from("sites").select("code,name,active").order("sort");
  const sites = (siteRows ?? []).filter((s) => s.active);
  const site = sites.find((s) => s.code === sp.site)?.code ?? sites[0]?.code ?? "S2";
  const { tents, inTent } = await loadTents(sb, shelterNow().day, site);
  const ready = tents.filter((t) => isReady(t, inTent.get(t.id)?.length ?? 0));
  return (
    <>
      <div>
        <Link className="eyebrow" href={`/ops/tents?site=${site}`}>‹ Roster</Link>
        <h1 className="page-title">New intake</h1>
      </div>
      {sp.err && MSG[sp.err] && <div className="err">{MSG[sp.err]}</div>}
      <div className="row" role="group" aria-label="Site">
        {sites.map((s) => <Link key={s.code} className={`btn small${s.code === site ? " primary" : ""}`} href={`/ops/tents/intake?site=${s.code}`}>{s.name}</Link>)}
      </div>
      {ready.length === 0 ? (
        <section className="card stack">
          <b>No beds are ready for intake at this site.</b>
          <span className="muted">Beds waiting on a tent clean-out or replacement show on <Link href={`/ops/tents?site=${site}&show=cleanout`}>Roster</Link>. A Lead or Admin marks them done.</span>
        </section>
      ) : (
        <form action={intake.bind(null, site)} className="card stack">
          <label>Bed ({ready.length} ready)
            <select className="input" name="tent" required defaultValue="">
              <option value="" disabled>Pick a bed</option>
              {ready.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}
            </select>
          </label>
          <label>Full name<input className="input" name="full_name" maxLength={120} required autoComplete="off" /></label>
          <label>Clarity UID<input className="input" name="uid" maxLength={40} autoComplete="off" /></label>
          <button className="btn primary">Move in</button>
          <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>Only beds that are open, empty and not waiting on a tent clean-out or replacement are listed. Other details go in Records.</p>
        </form>
      )}
    </>
  );
}

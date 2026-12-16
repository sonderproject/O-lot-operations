import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

export default async function Forms() {
  await requireUser();
  const { data: sites } = await (await supabase()).from("sites").select("code,name,active").order("sort");
  return (
    <>
      <h1 className="page-title">Forms</h1>
      <section className="card list">
        <h2 className="section-title">Daily wellness roster</h2>
        <p className="muted" style={{ margin: 0 }}>Today&apos;s tents and names, ready to print for the round.</p>
        {(sites ?? []).filter((s) => s.active).map((s) => (
          <div key={s.code} className="li row">
            <b className="grow">{s.name}</b>
            <Link className="btn small" href={`/ops/forms/roster?site=${s.code}&round=am`}>Morning</Link>
            <Link className="btn small" href={`/ops/forms/roster?site=${s.code}&round=pm`}>Evening</Link>
          </div>
        ))}
      </section>
      <section className="card list">
        <h2 className="section-title">Notices</h2>
        <div className="li"><b>Declutter notice</b><span className="muted">Coming soon: waiting on the template.</span></div>
        <div className="li"><b>TOS / exit notice</b><span className="muted">Coming soon: waiting on the template.</span></div>
      </section>
    </>
  );
}

import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { POST_MATRIX, POST_RULE, SUSPENSION_POLICY } from "@/lib/ops/reference";

export default async function Reference() {
  await requireUser();
  return (
    <>
      <div><Link className="eyebrow" href="/ops/forms">‹ Forms</Link><h1 className="page-title">Reference</h1></div>
      <section id="suspensions" className="card list">
        <h2 className="section-title">Suspension policy</h2>
        {SUSPENSION_POLICY.map((r) => (
          <div key={r.no} className="li">
            <div className="row"><b className="grow">{r.no}. {r.behavior}</b>{r.timeframe && <span className="tag warn">{r.timeframe}</span>}</div>
            {r.examples && <span className="muted" style={{ fontSize: ".9rem" }}>{r.examples}</span>}
          </div>
        ))}
      </section>
      <section id="post" className="card list">
        <h2 className="section-title">Post quick reference</h2>
        <p className="muted" style={{ margin: 0 }}>{POST_RULE}</p>
        {POST_MATRIX.map((r) => (
          <div key={r.trigger} className="li">
            <b>{r.trigger}</b>
            <span style={{ fontSize: ".9rem" }}>Category: {r.category} · Clarity: {r.clarity}</span>
            <span className="muted" style={{ fontSize: ".9rem" }}>Example note: {r.example}</span>
          </div>
        ))}
      </section>
    </>
  );
}

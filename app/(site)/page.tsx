import Link from "next/link";
import { FORMS_CATEGORY, publicClient, resourceHref } from "@/lib/public";
import Linkify from "@/components/Linkify";

export const revalidate = 60;

export default async function Home() {
  const sb = publicClient();
  const [{ data: notices }, { data: forms }] = await Promise.all([
    sb.from("notices").select("id,title,body,pinned,created_at").order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(5),
    sb.from("resources").select("id,title,description,url,file_path").eq("category", FORMS_CATEGORY).order("title").limit(8),
  ]);
  return (
    <>
      <section className="card stack" style={{ padding: "1.5rem", borderWidth: 2, borderColor: "var(--accent)" }}>
        <div className="eyebrow">Staff</div>
        <h1 className="page-title" style={{ margin: 0 }}>Sign in to O-lot Ops</h1>
        <p className="muted" style={{ margin: 0 }}>Today&apos;s shift, posts, coverage and supplies.</p>
        <Link href="/login" className="btn primary" style={{ fontSize: "1.15rem", padding: "1rem", textAlign: "center", justifyContent: "center" }}>Sign in</Link>
        <p className="muted" style={{ margin: 0, fontSize: ".9rem" }}>Got an invite? <Link href="/join">Create your account</Link>.</p>
      </section>
      <div><div className="eyebrow">Public</div><h2 className="section-title">Notices, forms and resources</h2></div>
      <Link href="/directory" className="card" style={{ color: "inherit" }}><div className="eyebrow">Start here</div><h2 className="section-title">Referral directory</h2><span className="muted">Search for a need (food, ID, housing, health…) and find who to refer to.</span></Link>
      <section className="stack"><div className="row"><h2 className="section-title grow">Latest notices</h2><Link href="/notices">All notices</Link></div>
        {(notices ?? []).length === 0 && <div className="card muted">No notices right now.</div>}
        {(notices ?? []).map((n) => (
          <article key={n.id} className="card"><div className="row"><b className="grow">{n.title}</b>{n.pinned && <span className="tag warn">Pinned</span>}</div>
            {n.body && <p style={{ whiteSpace: "pre-wrap", margin: 0 }}><Linkify text={n.body} /></p>}</article>
        ))}
      </section>
      <section className="stack"><div className="row"><h2 className="section-title grow">Forms</h2><Link href="/forms">All forms</Link></div>
        <div className="card list">
          {(forms ?? []).length === 0 && <p className="muted">No forms yet.</p>}
          {(forms ?? []).map((f) => { const h = resourceHref(f); return (
            <div key={f.id} className="li">{h ? <a href={h} target="_blank" rel="noopener noreferrer"><b>{f.title}</b></a> : <b>{f.title}</b>}
              {f.description && <span className="muted"><Linkify text={f.description} /></span>}</div>); })}
        </div>
      </section>
    </>
  );
}

import { publicClient } from "@/lib/public";
import Linkify from "@/components/Linkify";

export const revalidate = 60;

export default async function Notices() {
  const { data } = await publicClient().from("notices").select("id,title,body,pinned,created_at,expires_at").order("pinned", { ascending: false }).order("created_at", { ascending: false });
  return (
    <>
      <div><div className="eyebrow">Announcements</div><h1 className="page-title">Notices</h1></div>
      {(data ?? []).length === 0 && <div className="card muted">No notices.</div>}
      {(data ?? []).map((n) => (
        <article key={n.id} className="card"><div className="row"><h2 className="section-title grow">{n.title}</h2>{n.pinned && <span className="tag warn">Pinned</span>}</div>
          <span className="muted">{new Date(n.created_at).toLocaleDateString()}{n.expires_at && <> · until {new Date(n.expires_at).toLocaleDateString()}</>}</span>
          {n.body && <p style={{ whiteSpace: "pre-wrap", margin: 0 }}><Linkify text={n.body} /></p>}</article>
      ))}
    </>
  );
}

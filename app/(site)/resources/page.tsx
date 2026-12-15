import { publicClient, resourceHref, type Resource } from "@/lib/public";
import Linkify from "@/components/Linkify";

export default async function Resources({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  let query = publicClient().from("resources").select("id,title,description,category,url,file_path").order("category").order("title");
  const s = (q ?? "").replace(/[%_,()]/g, " ").trim().slice(0, 80);
  if (s) query = query.or(`title.ilike.%${s}%,description.ilike.%${s}%,category.ilike.%${s}%`);
  const { data } = await query;
  const groups = new Map<string, Resource[]>();
  (data ?? []).forEach((r) => groups.set(r.category, [...(groups.get(r.category) ?? []), r as Resource]));
  return (
    <>
      <div><div className="eyebrow">Library</div><h1 className="page-title">Resources</h1></div>
      <form className="row"><input className="input grow" name="q" defaultValue={q} placeholder="Search resources" /><button className="btn">Search</button></form>
      {groups.size === 0 && <div className="card muted">{s ? "No matches." : "No resources yet."}</div>}
      {[...groups].map(([cat, rs]) => (
        <section key={cat} className="stack"><h2 className="section-title">{cat}</h2>
          <div className="card list">{rs.map((r) => { const h = resourceHref(r); return (
            <div key={r.id} className="li">{h ? <a href={h} target="_blank" rel="noopener noreferrer"><b>{r.title}</b> {r.file_path ? "(download)" : ""}</a> : <b>{r.title}</b>}
              {r.description && <span className="muted"><Linkify text={r.description} /></span>}</div>); })}</div></section>
      ))}
    </>
  );
}

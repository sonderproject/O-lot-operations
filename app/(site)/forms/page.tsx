import { FORMS_CATEGORY, publicClient, resourceHref } from "@/lib/public";
import Linkify from "@/components/Linkify";

export const revalidate = 60;

export default async function Forms() {
  const { data } = await publicClient().from("resources").select("id,title,description,url,file_path").eq("category", FORMS_CATEGORY).order("title");
  return (
    <>
      <div><div className="eyebrow">Operations</div><h1 className="page-title">Forms</h1><p className="muted">Open a form link or download the file.</p></div>
      <div className="card list">
        {(data ?? []).length === 0 && <p className="muted">No forms yet.</p>}
        {(data ?? []).map((f) => { const h = resourceHref(f); return (
          <div key={f.id} className="li">{h ? <a href={h} target="_blank" rel="noopener noreferrer"><b>{f.title}</b> {f.file_path ? "(download)" : ""}</a> : <b>{f.title}</b>}
            {f.description && <span className="muted"><Linkify text={f.description} /></span>}</div>); })}
      </div>
    </>
  );
}

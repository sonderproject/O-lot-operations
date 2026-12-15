import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

export default async function Forms() {
  const me = await requireUser();
  const sb = await supabase();
  const { data: forms } = await sb.from("forms").select("id,title,description").eq("active", true).order("title");
  return (
    <>
      <div className="row"><div className="grow"><div className="eyebrow">Operations</div><h1 className="page-title">Forms</h1></div>
        {me.role === "admin" && <Link className="btn" href="/forms/manage">Manage forms</Link>}</div>
      <div className="card list">
        {(forms ?? []).length === 0 && <p className="muted">No forms yet.{me.role === "admin" && <> <Link href="/forms/manage">Create the first one</Link>.</>}</p>}
        {(forms ?? []).map((f) => (
          <div key={f.id} className="li"><Link href={`/forms/${f.id}`}><b>{f.title}</b></Link>{f.description && <span className="muted">{f.description}</span>}</div>
        ))}
      </div>
    </>
  );
}

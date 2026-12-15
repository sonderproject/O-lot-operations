import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

const LABEL: Record<string, string> = { new: "New", in_progress: "In progress", done: "Done" };

export default async function Submissions({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const me = await requireUser();
  const { status } = await searchParams;
  const sb = await supabase();
  let q = sb.from("form_submissions").select("id,status,created_at,forms(title),profiles!form_submissions_submitted_by_fkey(full_name,email)").order("created_at", { ascending: false }).limit(200);
  if (me.role !== "admin") q = q.eq("submitted_by", me.id);
  if (status && LABEL[status]) q = q.eq("status", status);
  const { data } = await q;
  return (
    <>
      <div><div className="eyebrow">{me.role === "admin" ? "Review queue" : "Yours"}</div><h1 className="page-title">{me.role === "admin" ? "Submissions" : "My submissions"}</h1></div>
      <div className="row">
        <Link className="btn small" href="/submissions">All</Link>
        {Object.entries(LABEL).map(([k, v]) => <Link key={k} className="btn small" href={`/submissions?status=${k}`}>{v}</Link>)}
      </div>
      <div className="card list">
        {(data ?? []).length === 0 && <p className="muted">Nothing here.</p>}
        {(data ?? []).map((s) => {
          const who = s.profiles as unknown as { full_name: string; email: string } | null;
          return (
            <div key={s.id} className="li">
              <div className="row"><Link href={`/submissions/${s.id}`}><b>{(s.forms as unknown as { title: string } | null)?.title ?? "Form"}</b></Link>
                <span className={`tag ${s.status === "new" ? "new" : s.status === "done" ? "ok" : "warn"}`}>{LABEL[s.status]}</span></div>
              <span className="muted">{me.role === "admin" && <>{who?.full_name || who?.email} · </>}{new Date(s.created_at).toLocaleString()}</span>
            </div>
          );
        })}
      </div>
    </>
  );
}

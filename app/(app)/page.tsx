import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

export default async function Home() {
  const me = await requireUser();
  const sb = await supabase();
  const [{ data: notices }, { data: reads }, { data: mine }, { count: queue }] = await Promise.all([
    sb.from("notices").select("id,title,requires_ack,pinned,created_at").order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(20),
    sb.from("notice_reads").select("notice_id,acknowledged_at").eq("user_id", me.id),
    sb.from("form_submissions").select("id,status,created_at,forms(title)").eq("submitted_by", me.id).order("created_at", { ascending: false }).limit(5),
    me.role === "admin" ? sb.from("form_submissions").select("id", { count: "exact", head: true }).eq("status", "new") : Promise.resolve({ count: 0 }),
  ]);
  const read = new Map((reads ?? []).map((r) => [r.notice_id, r.acknowledged_at]));
  const todo = (notices ?? []).filter((n) => !read.has(n.id) || (n.requires_ack && !read.get(n.id)));
  return (
    <>
      <div><div className="eyebrow">{me.role === "admin" ? "Admin" : "Staff"}</div><h1 className="page-title">Hi{me.full_name ? `, ${me.full_name.split(" ")[0]}` : ""}</h1></div>
      {me.role === "admin" && !!queue && <div className="flag"><b>{queue} new submission{queue === 1 ? "" : "s"}</b> waiting. <Link href="/submissions">Open the queue</Link></div>}
      <section className="stack">
        <h2 className="section-title">Needs your attention</h2>
        <div className="card list">
          {todo.length === 0 && <p className="muted">All caught up.</p>}
          {todo.map((n) => (
            <div key={n.id} className="li"><Link href="/notices"><b>{n.title}</b></Link>
              <span className="muted">{n.requires_ack ? "Please read and acknowledge" : "Unread"}</span></div>
          ))}
        </div>
      </section>
      <section className="stack">
        <h2 className="section-title">Your recent submissions</h2>
        <div className="card list">
          {(mine ?? []).length === 0 && <p className="muted">Nothing submitted yet. <Link href="/forms">Browse forms</Link></p>}
          {(mine ?? []).map((s) => (
            <div key={s.id} className="li"><Link href={`/submissions/${s.id}`}>{(s.forms as unknown as { title: string } | null)?.title ?? "Form"}</Link>
              <span className="muted">{new Date(s.created_at).toLocaleDateString()} · {s.status.replace("_", " ")}</span></div>
          ))}
        </div>
      </section>
    </>
  );
}

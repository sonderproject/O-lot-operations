import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import FilterList from "@/components/ops/FilterList";
import { resolveNotice } from "@/lib/ops/notice-actions";
import { dayLabel, shelterNow } from "@/lib/ops/time";

// Every notice served to a client, with its due date and the filled copy (owner, 2026-12-17).
// TOS ones only reach Admins (row-level security).
export default async function NoticesServed() {
  await requireUser();
  const sb = await supabase();
  const [{ data: rows }, { data: people }, { data: tents }] = await Promise.all([
    sb.from("notice_serves").select("id,title,category,served_on,due_on,resolved_at,file_id,served_by,participant_id,participants(full_name,uid,tent_id)").order("served_on", { ascending: false }).order("created_at", { ascending: false }).limit(300),
    sb.from("profiles").select("id,full_name,email"),
    sb.from("tents").select("id,code"),
  ]);
  const who = new Map((people ?? []).map((p) => [p.id, p.full_name || p.email]));
  const code = new Map((tents ?? []).map((t) => [t.id, t.code]));
  const today = shelterNow().day;
  return (
    <>
      <div><Link href="/ops/records" className="muted">‹ Records</Link><h1 className="page-title">Notices served</h1></div>
      <FilterList rows=".li" placeholder="Search notice, name, tent or UID" />
      <section className="card list">
        {(rows ?? []).map((n) => {
          const p = (Array.isArray(n.participants) ? n.participants[0] : n.participants) as { full_name: string; uid: string | null; tent_id: string | null } | null;
          const late = !n.resolved_at && n.due_on && n.due_on < today;
          return (
            <div key={n.id} className="li" data-q={`${n.title} ${p?.full_name ?? ""} ${p?.uid ?? ""} ${code.get(p?.tent_id ?? "") ?? ""}`}>
              <div className="row"><b className="grow">{n.title}</b>{n.category === "tos" && <span className="tag late">TOS</span>}
                <span className={`tag ${n.resolved_at ? "ok" : late ? "urgent" : n.due_on ? "soon" : ""}`}>{n.resolved_at ? "Done" : late ? "Late" : n.due_on ? `Due ${dayLabel(n.due_on)}` : "Served"}</span></div>
              <div className="muted" style={{ fontSize: ".85rem" }}>{p?.full_name ?? "Client"}{p?.tent_id ? ` · Tent ${code.get(p.tent_id) ?? "?"}` : ""}{p?.uid ? ` · UID ${p.uid}` : ""} · served {dayLabel(n.served_on)} by {who.get(n.served_by ?? "") ?? "someone"}</div>
              <div className="row" style={{ gap: 8 }}>
                {n.file_id && <a className="btn small" href={`/ops/files/${n.file_id}?for=print`} target="_blank" rel="noopener">Open copy</a>}
                {!n.resolved_at && n.due_on && <form action={resolveNotice.bind(null, n.id)}><button className="btn small">Mark done</button></form>}
              </div>
            </div>
          );
        })}
        {!(rows ?? []).length && <p className="muted" style={{ margin: 0 }}>No notices served yet. Fill one in from Forms.</p>}
      </section>
    </>
  );
}

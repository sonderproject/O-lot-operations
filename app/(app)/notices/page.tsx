import { revalidatePath } from "next/cache";
import { requireAdmin, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

async function post(fd: FormData) {
  "use server";
  const me = await requireAdmin();
  const title = String(fd.get("title") ?? "").trim();
  if (!title) return;
  const days = Number(fd.get("days") || 0);
  const sb = await supabase();
  await sb.from("notices").insert({
    title, body: String(fd.get("body") ?? "").trim(), requires_ack: fd.get("ack") === "on", pinned: fd.get("pinned") === "on",
    expires_at: days > 0 ? new Date(Date.now() + days * 864e5).toISOString() : null, created_by: me.id,
  });
  revalidatePath("/", "layout");
}
async function mark(id: string, ack: boolean) {
  "use server";
  const me = await requireUser();
  const sb = await supabase();
  await sb.from("notice_reads").upsert({ notice_id: id, user_id: me.id, ...(ack ? { acknowledged_at: new Date().toISOString() } : {}) }, { onConflict: "notice_id,user_id" });
  revalidatePath("/", "layout");
}
async function remove(id: string) {
  "use server";
  await requireAdmin();
  const sb = await supabase();
  await sb.from("notices").delete().eq("id", id);
  revalidatePath("/", "layout");
}

export default async function Notices() {
  const me = await requireUser();
  const sb = await supabase();
  const admin = me.role === "admin";
  const [{ data: notices }, { data: reads }, { count: team }] = await Promise.all([
    sb.from("notices").select("*").order("pinned", { ascending: false }).order("created_at", { ascending: false }),
    sb.from("notice_reads").select("notice_id,user_id,acknowledged_at"),
    admin ? sb.from("profiles").select("id", { count: "exact", head: true }).eq("active", true) : Promise.resolve({ count: 0 }),
  ]);
  const mine = new Map((reads ?? []).filter((r) => r.user_id === me.id).map((r) => [r.notice_id, r.acknowledged_at]));
  return (
    <>
      <div><div className="eyebrow">Announcements</div><h1 className="page-title">Notices</h1></div>
      {admin && (
        <details className="card"><summary>Post a notice</summary>
          <form action={post} className="stack" style={{ marginTop: 12 }}>
            <label>Title<input className="input" name="title" required /></label>
            <label>Details<textarea name="body" /></label>
            <label>Expires after (days, blank = never)<input className="input" name="days" type="number" min={1} /></label>
            <label className="check"><input type="checkbox" name="ack" />Staff must acknowledge</label>
            <label className="check"><input type="checkbox" name="pinned" />Pin to top</label>
            <button className="btn primary">Post</button>
          </form>
        </details>
      )}
      {(notices ?? []).length === 0 && <div className="card muted">No notices.</div>}
      {(notices ?? []).map((n) => {
        const isRead = mine.has(n.id), acked = !!mine.get(n.id);
        const rs = (reads ?? []).filter((r) => r.notice_id === n.id);
        return (
          <article key={n.id} className="card">
            <div className="row"><h2 className="section-title grow">{n.title}</h2>
              {n.pinned && <span className="tag warn">Pinned</span>}
              {!isRead && <span className="tag new">New</span>}
              {n.requires_ack && <span className="tag">{acked ? "Acknowledged" : "Needs acknowledgment"}</span>}</div>
            <span className="muted">{new Date(n.created_at).toLocaleDateString()}{n.expires_at && <> · expires {new Date(n.expires_at).toLocaleDateString()}</>}</span>
            {n.body && <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{n.body}</p>}
            <div className="row">
              {n.requires_ack && !acked && <form action={mark.bind(null, n.id, true)}><button className="btn primary small">I have read this</button></form>}
              {!n.requires_ack && !isRead && <form action={mark.bind(null, n.id, false)}><button className="btn small">Mark read</button></form>}
              {admin && <span className="muted">{rs.length} read{n.requires_ack && <>, {rs.filter((r) => r.acknowledged_at).length} of {team} acknowledged</>}</span>}
              {admin && <form action={remove.bind(null, n.id)}><button className="btn danger small">Delete</button></form>}
            </div>
          </article>
        );
      })}
    </>
  );
}

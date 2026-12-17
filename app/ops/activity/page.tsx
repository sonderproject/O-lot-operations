import { requireAdmin } from "@/lib/auth";
import FilterList from "@/components/ops/FilterList";
import { supabase } from "@/lib/supabase/server";

const TABLE: Record<string, string> = {
  profiles: "Login", choices: "Dropdown choice", invites: "Invite", sites: "Site", shift_types: "Shift settings", staff: "Staff", staff_patterns: "Weekly schedule",
  coverage_events: "Coverage", posts: "Post", post_assignments: "Post assignment", shift_notes: "Coverage note", handoffs: "Handoff", supplies: "Supply", tents: "Tent", participants: "Participant", wellness_checks: "Wellness check", tasks: "Task", task_done: "Task check-off", task_comments: "Task comment", records: "Record", files: "File",
};
const ACTION: Record<string, string> = { insert: "added", update: "changed", delete: "removed" };

type Row = { id: number; at: string; actor: string | null; tbl: string; action: string; old_row: Record<string, unknown> | null; new_row: Record<string, unknown> | null };

export default async function Activity({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  await requireAdmin();
  const { all } = await searchParams;
  const sb = await supabase();
  let q = sb.from("audit_log").select("id,at,actor,tbl,action,old_row,new_row").order("at", { ascending: false }).limit(150);
  if (!all) q = q.not("actor", "is", null); // hide the one-time sheet import
  const [{ data }, { data: people }, { data: staff }, { data: access }] = await Promise.all([q, sb.from("profiles").select("id,full_name,email"), sb.from("staff").select("id,full_name"),
    sb.from("access_log").select("id,at,actor,action,what,rows").order("at", { ascending: false }).limit(60)]);
  const who = new Map((people ?? []).map((p) => [p.id, p.full_name || p.email]));
  const staffName = new Map((staff ?? []).map((s) => [s.id, s.full_name]));
  const detail = (r: Row) => {
    const x = (r.new_row ?? r.old_row ?? {}) as Record<string, string>;
    const bits = [x.full_name, x.client_name, x.email, x.staff_id && staffName.get(x.staff_id), x.day, x.shift && `shift ${x.shift}`, x.kind, x.role, x.code, x.round, x.status, x.title, x.body].filter(Boolean);
    return bits.join(" · ");
  };
  return (
    <>
      <div><div className="eyebrow">Admin</div><h1 className="page-title">Activity</h1></div>
      <p className="muted">Every change, who made it and when. {all ? <a href="/ops/activity">Hide the sheet import</a> : <a href="/ops/activity?all=1">Show the sheet import too</a>}</p>
      <details className="card">
        <summary>Exports, Clarity note copies and file downloads ({(access ?? []).length})</summary>
        <div className="list" style={{ marginTop: 6 }}>
          {(access ?? []).map((a) => (
            <div key={a.id} className="li">
              <div><b>{who.get(a.actor) ?? "Someone"}</b> {a.action === "export" ? `exported ${a.what}` : a.action === "clarity_note" ? "copied a Clarity note" : "opened a file"}{a.rows != null ? ` · ${a.rows} rows` : ""}</div>
              <div className="muted" style={{ fontSize: ".85rem" }}>{new Date(a.at).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</div>
            </div>
          ))}
          {(access ?? []).length === 0 && <p className="muted">Nothing yet.</p>}
        </div>
      </details>
      <FilterList rows=".card.list > .li" placeholder="Search who, what or when" />
      <div className="card list">
        {(data ?? []).length === 0 && <p className="muted">Nothing yet.</p>}
        {((data ?? []) as Row[]).map((r) => (
          <div key={r.id} className="li">
            <div><b>{r.actor ? who.get(r.actor) ?? "Someone" : "Import"}</b> {ACTION[r.action]} {TABLE[r.tbl]?.toLowerCase() ?? r.tbl}</div>
            <div className="muted" style={{ fontSize: ".85rem" }}>{new Date(r.at).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}{detail(r) && ` · ${detail(r)}`}</div>
          </div>
        ))}
      </div>
    </>
  );
}

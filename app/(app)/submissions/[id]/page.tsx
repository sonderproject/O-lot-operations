import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import type { Field } from "@/lib/forms";

async function update(id: string, fd: FormData) {
  "use server";
  await requireAdmin();
  const status = String(fd.get("status"));
  if (!["new", "in_progress", "done"].includes(status)) return;
  const sb = await supabase();
  await sb.from("form_submissions").update({ status, admin_note: String(fd.get("note") ?? "").slice(0, 5000), updated_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/", "layout");
}

export default async function Submission({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sent?: string }> }) {
  const me = await requireUser();
  const { id } = await params;
  const { sent } = await searchParams;
  const sb = await supabase();
  const { data: s } = await sb.from("form_submissions").select("*,forms(title,fields),profiles!form_submissions_submitted_by_fkey(full_name,email)").eq("id", id).single();
  if (!s) notFound();
  const form = s.forms as unknown as { title: string; fields: Field[] };
  const who = s.profiles as unknown as { full_name: string; email: string };
  const answers = s.answers as Record<string, string | boolean>;
  return (
    <>
      <div><div className="eyebrow">Submission</div><h1 className="page-title">{form.title}</h1>
        <p className="muted">{who.full_name || who.email} · {new Date(s.created_at).toLocaleString()} · <b>{s.status.replace("_", " ")}</b></p></div>
      {sent && <div className="flag">Submitted. An admin will review it.</div>}
      <div className="card list">
        {form.fields.map((f) => (
          <div key={f.id} className="li"><span className="muted">{f.label}</span>
            <span style={{ whiteSpace: "pre-wrap" }}>{f.type === "checkbox" ? (answers[f.id] ? "Yes" : "No") : String(answers[f.id] || "—")}</span></div>
        ))}
      </div>
      {s.admin_note && me.role !== "admin" && <div className="card"><span className="eyebrow">Note from admin</span>{s.admin_note}</div>}
      {me.role === "admin" && (
        <form action={update.bind(null, id)} className="card">
          <label>Status<select name="status" defaultValue={s.status}><option value="new">New</option><option value="in_progress">In progress</option><option value="done">Done</option></select></label>
          <label>Note (visible to the submitter)<textarea name="note" defaultValue={s.admin_note} /></label>
          <button className="btn primary">Save</button>
        </form>
      )}
    </>
  );
}

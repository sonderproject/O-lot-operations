import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { fieldsToLines, parseFieldLines, type Field } from "@/lib/forms";

async function save(id: string | null, fd: FormData) {
  "use server";
  const me = await requireAdmin();
  const sb = await supabase();
  const title = String(fd.get("title") ?? "").trim();
  if (!title) return;
  const row = { title, description: String(fd.get("description") ?? "").trim(), fields: parseFieldLines(String(fd.get("fields") ?? "")), active: fd.get("active") === "on" };
  if (id) await sb.from("forms").update(row).eq("id", id);
  else await sb.from("forms").insert({ ...row, created_by: me.id });
  revalidatePath("/forms", "layout");
}
async function remove(id: string) {
  "use server";
  await requireAdmin();
  const sb = await supabase();
  await sb.from("forms").delete().eq("id", id);
  revalidatePath("/forms", "layout");
}

function Editor({ id, f }: { id: string | null; f?: { title: string; description: string; fields: Field[]; active: boolean } }) {
  return (
    <form action={save.bind(null, id)} className="stack">
      <label>Title<input className="input" name="title" defaultValue={f?.title} required /></label>
      <label>Description<input className="input" name="description" defaultValue={f?.description} /></label>
      <label>Fields (one per line: Label | type | required | options)
        <textarea name="fields" defaultValue={f ? fieldsToLines(f.fields) : "Your name | text | required\nWhat happened | textarea | required\nPriority | choice | required | Low, Medium, High\nDate | date"} />
      </label>
      <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>Types: text, textarea, choice, date, checkbox. Options only for choice.</p>
      <label className="check"><input type="checkbox" name="active" defaultChecked={f?.active ?? true} />Open for submissions</label>
      <div className="row"><button className="btn primary">{id ? "Save changes" : "Create form"}</button></div>
    </form>
  );
}

export default async function Manage() {
  await requireAdmin();
  const sb = await supabase();
  const { data: forms } = await sb.from("forms").select("*").order("created_at", { ascending: false });
  return (
    <>
      <div><div className="eyebrow">Admin</div><h1 className="page-title">Manage forms</h1></div>
      <section className="card"><h2 className="section-title">New form</h2><Editor id={null} /></section>
      {(forms ?? []).map((f) => (
        <section key={f.id} className="card">
          <details><summary>{f.title} {!f.active && <span className="tag warn">Closed</span>}</summary>
            <div className="stack" style={{ marginTop: 12 }}>
              <Editor id={f.id} f={f as never} />
              <form action={remove.bind(null, f.id)}><button className="btn danger small">Delete form and its submissions</button></form>
            </div>
          </details>
        </section>
      ))}
    </>
  );
}

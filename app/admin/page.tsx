import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { FORMS_CATEGORY, resourceHref } from "@/lib/public";

function refresh() { revalidatePath("/", "layout"); }

async function postNotice(fd: FormData) {
  "use server";
  const me = await requireAdmin();
  const title = String(fd.get("title") ?? "").trim();
  if (!title) return;
  const days = Number(fd.get("days") || 0);
  const sb = await supabase();
  await sb.from("notices").insert({ title, body: String(fd.get("body") ?? "").trim(), pinned: fd.get("pinned") === "on",
    expires_at: days > 0 ? new Date(Date.now() + days * 864e5).toISOString() : null, created_by: me.id });
  refresh();
}
async function deleteNotice(id: string) {
  "use server";
  await requireAdmin();
  await (await supabase()).from("notices").delete().eq("id", id);
  refresh();
}
async function addResource(fd: FormData) {
  "use server";
  const me = await requireAdmin();
  const sb = await supabase();
  const title = String(fd.get("title") ?? "").trim();
  if (!title) return;
  let url = String(fd.get("url") ?? "").trim() || null;
  if (url && !/^https?:\/\//i.test(url)) url = null;
  let file_path: string | null = null;
  const file = fd.get("file");
  if (file instanceof File && file.size > 0) {
    if (file.size > 10 * 1024 * 1024) return;
    file_path = `${crypto.randomUUID()}/${file.name.replace(/[^\w.\-]+/g, "_")}`;
    const { error } = await sb.storage.from("resources").upload(file_path, file, { contentType: file.type || undefined });
    if (error) return;
  }
  if (!url && !file_path) return;
  const isForm = fd.get("kind") === "form";
  await sb.from("resources").insert({ title, description: String(fd.get("description") ?? "").trim(),
    category: isForm ? FORMS_CATEGORY : String(fd.get("category") ?? "").trim() || "General", url, file_path, created_by: me.id });
  refresh();
}
async function deleteResource(id: string, path: string | null) {
  "use server";
  await requireAdmin();
  const sb = await supabase();
  if (path) await sb.storage.from("resources").remove([path]);
  await sb.from("resources").delete().eq("id", id);
  refresh();
}
async function signOut() {
  "use server";
  await (await supabase()).auth.signOut();
  redirect("/login");
}

export default async function Admin() {
  const me = await requireAdmin();
  const sb = await supabase();
  const [{ data: notices }, { data: resources }] = await Promise.all([
    sb.from("notices").select("id,title,pinned,created_at").order("created_at", { ascending: false }),
    sb.from("resources").select("id,title,category,url,file_path").order("category").order("title"),
  ]);
  return (
    <main className="shell">
      <div className="row"><div className="grow"><div className="eyebrow">Admin · {me.email}</div><h1 className="page-title">Manage content</h1></div>
        <Link className="btn small" href="/">View site</Link><form action={signOut}><button className="btn small">Sign out</button></form></div>
      <div className="flag">Everything posted here is public. Don&apos;t add client or internal information.</div>

      <section className="stack"><h2 className="section-title">Post a notice</h2>
        <form action={postNotice} className="card">
          <label>Title<input className="input" name="title" required /></label>
          <label>Details<textarea name="body" /></label>
          <label>Hide after (days, blank = never)<input className="input" name="days" type="number" min={1} /></label>
          <label className="check"><input type="checkbox" name="pinned" />Pin to top</label>
          <button className="btn primary">Post</button></form>
        <div className="card list">{(notices ?? []).length === 0 && <p className="muted">No notices.</p>}
          {(notices ?? []).map((n) => (<div key={n.id} className="li"><div className="row"><span className="grow">{n.title} {n.pinned && <span className="tag warn">Pinned</span>}</span>
            <form action={deleteNotice.bind(null, n.id)}><button className="btn danger small">Delete</button></form></div></div>))}</div>
      </section>

      <section className="stack"><h2 className="section-title">Add a form or resource</h2>
        <form action={addResource} className="card">
          <label>Type<select name="kind" defaultValue="form"><option value="form">Form (link or file)</option><option value="resource">Resource</option></select></label>
          <label>Title<input className="input" name="title" required /></label>
          <label>Category (resources only)<input className="input" name="category" placeholder="General" /></label>
          <label>Description<input className="input" name="description" /></label>
          <label>Link (https://…)<input className="input" name="url" type="url" /></label>
          <label>Or upload a file (max 10 MB)<input name="file" type="file" /></label>
          <button className="btn primary">Add</button></form>
        <div className="card list">{(resources ?? []).length === 0 && <p className="muted">Nothing yet.</p>}
          {(resources ?? []).map((r) => { const h = resourceHref(r); return (<div key={r.id} className="li"><div className="row">
            <span className="grow">{h ? <a href={h} target="_blank" rel="noopener noreferrer">{r.title}</a> : r.title} <span className="tag">{r.category}</span></span>
            <form action={deleteResource.bind(null, r.id, r.file_path)}><button className="btn danger small">Delete</button></form></div></div>); })}</div>
      </section>
    </main>
  );
}

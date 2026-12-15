import { revalidatePath } from "next/cache";
import { requireAdmin, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

async function add(fd: FormData) {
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
    const safe = file.name.replace(/[^\w.\-]+/g, "_");
    file_path = `${crypto.randomUUID()}/${safe}`;
    const { error } = await sb.storage.from("resources").upload(file_path, file, { contentType: file.type || undefined });
    if (error) return;
  }
  if (!url && !file_path) return;
  await sb.from("resources").insert({
    title, description: String(fd.get("description") ?? "").trim(), category: String(fd.get("category") ?? "").trim() || "General",
    url, file_path, created_by: me.id,
  });
  revalidatePath("/resources");
}
async function remove(id: string, path: string | null) {
  "use server";
  await requireAdmin();
  const sb = await supabase();
  if (path) await sb.storage.from("resources").remove([path]);
  await sb.from("resources").delete().eq("id", id);
  revalidatePath("/resources");
}

export default async function Resources({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const me = await requireUser();
  const { q } = await searchParams;
  const sb = await supabase();
  let query = sb.from("resources").select("*").order("category").order("title");
  if (q) { const s = q.replace(/[%_,()]/g, " ").trim(); if (s) query = query.or(`title.ilike.%${s}%,description.ilike.%${s}%,category.ilike.%${s}%`); }
  const { data } = await query;
  const items = await Promise.all((data ?? []).map(async (r) => {
    let href = r.url as string | null;
    if (!href && r.file_path) href = (await sb.storage.from("resources").createSignedUrl(r.file_path, 600)).data?.signedUrl ?? null;
    return { ...r, href };
  }));
  const groups = new Map<string, typeof items>();
  items.forEach((r) => groups.set(r.category, [...(groups.get(r.category) ?? []), r]));
  const admin = me.role === "admin";
  return (
    <>
      <div><div className="eyebrow">Library</div><h1 className="page-title">Resources</h1></div>
      <form className="row"><input className="input grow" name="q" defaultValue={q} placeholder="Search resources" /><button className="btn">Search</button></form>
      {admin && (
        <details className="card"><summary>Add a resource</summary>
          <form action={add} className="stack" style={{ marginTop: 12 }}>
            <label>Title<input className="input" name="title" required /></label>
            <label>Category<input className="input" name="category" placeholder="General" /></label>
            <label>Description<input className="input" name="description" /></label>
            <label>Link (https://…)<input className="input" name="url" type="url" /></label>
            <label>Or upload a file (max 10 MB)<input name="file" type="file" /></label>
            <button className="btn primary">Add</button>
          </form>
        </details>
      )}
      {items.length === 0 && <div className="card muted">{q ? "No matches." : "No resources yet."}</div>}
      {[...groups].map(([cat, rs]) => (
        <section key={cat} className="stack"><h2 className="section-title">{cat}</h2>
          <div className="card list">{rs.map((r) => (
            <div key={r.id} className="li"><div className="row"><span className="grow">{r.href ? <a href={r.href} target="_blank" rel="noopener noreferrer"><b>{r.title}</b></a> : <b>{r.title}</b>}</span>
              {admin && <form action={remove.bind(null, r.id, r.file_path)}><button className="btn danger small">Delete</button></form>}</div>
              {r.description && <span className="muted">{r.description}</span>}</div>
          ))}</div></section>
      ))}
    </>
  );
}

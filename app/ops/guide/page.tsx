import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import FilterList from "@/components/ops/FilterList";
import PageHead from "@/components/ui/PageHead";
import { BookOpen } from "lucide-react";

// Team Guide (owner, 2026-12-18): internal page for staff, case manager and operational
// expectations, things to keep in mind about the shelter, operational needs and rules.
// Everyone signed in reads it; Admin adds and changes entries here. Changes are logged.
const UUID = /^[0-9a-f-]{36}$/i;
const clean = (v: FormDataEntryValue | null, max: number) => String(v ?? "").trim().slice(0, max);

function done(msg: string, anchor = ""): never {
  revalidatePath("/ops/guide");
  redirect(`/ops/guide?${msg}${anchor ? `#${anchor}` : ""}`);
}

async function saveItem(id: string, fd: FormData) {
  "use server";
  const me = await requireAdmin();
  const title = clean(fd.get("title"), 160);
  if (!UUID.test(id) || !title) done("err=title");
  const { error } = await (await supabase()).from("guide_items").update({ title, body: clean(fd.get("body"), 20000), updated_at: new Date().toISOString(), updated_by: me.id }).eq("id", id);
  done(error ? "err=save" : "ok=saved", `g-${id}`);
}

async function removeItem(id: string) {
  "use server";
  await requireAdmin();
  if (!UUID.test(id)) done("err=save");
  const { error } = await (await supabase()).from("guide_items").delete().eq("id", id);
  done(error ? "err=save" : "ok=removed");
}

async function addItem(section: string, fd: FormData) {
  "use server";
  await requireAdmin();
  const title = clean(fd.get("title"), 160);
  if (!UUID.test(section) || !title) done("err=title", `s-${section}`);
  const sb = await supabase();
  const { data: last } = await sb.from("guide_items").select("sort").eq("section_id", section).order("sort", { ascending: false }).limit(1).maybeSingle();
  const { error } = await sb.from("guide_items").insert({ section_id: section, title, body: clean(fd.get("body"), 20000), sort: (Number(last?.sort) || 0) + 1 });
  done(error ? "err=save" : "ok=added", `s-${section}`);
}

async function renameSection(id: string, fd: FormData) {
  "use server";
  await requireAdmin();
  const title = clean(fd.get("title"), 120);
  if (!UUID.test(id) || !title) done("err=title");
  const { error } = await (await supabase()).from("guide_sections").update({ title }).eq("id", id);
  done(error ? "err=save" : "ok=saved", `s-${id}`);
}

async function addSection(fd: FormData) {
  "use server";
  await requireAdmin();
  const title = clean(fd.get("title"), 120);
  if (!title) done("err=title");
  const sb = await supabase();
  const { data: last } = await sb.from("guide_sections").select("sort").order("sort", { ascending: false }).limit(1).maybeSingle();
  const { error } = await sb.from("guide_sections").insert({ title, sort: (Number(last?.sort) || 0) + 1 });
  done(error ? "err=save" : "ok=section");
}

async function removeSection(id: string) {
  "use server";
  await requireAdmin();
  if (!UUID.test(id)) done("err=save");
  const sb = await supabase();
  const { count } = await sb.from("guide_items").select("id", { count: "exact", head: true }).eq("section_id", id);
  if (count) done("err=notempty", `s-${id}`);
  const { error } = await sb.from("guide_sections").delete().eq("id", id);
  done(error ? "err=save" : "ok=removed");
}

const MSG: Record<string, string> = {
  "ok=saved": "Saved.", "ok=removed": "Removed.", "ok=added": "Entry added.", "ok=section": "Section added.",
  "err=title": "Type a title first.", "err=save": "Couldn't save. Try again.", "err=notempty": "Remove the entries in this section first.",
};

export default async function Guide({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const me = await requireUser();
  const admin = me.role === "admin";
  const sp = await searchParams;
  const sb = await supabase();
  const [{ data: sections }, { data: items }] = await Promise.all([
    sb.from("guide_sections").select("id,title").order("sort"),
    sb.from("guide_items").select("id,section_id,title,body,updated_at").order("sort").limit(2000),
  ]);
  const msg = sp.err ? MSG[`err=${sp.err}`] : sp.ok ? MSG[`ok=${sp.ok}`] : null;
  const total = (items ?? []).length;
  return (
    <>
      <PageHead icon={BookOpen} area="staff" eyebrow="For staff only" title="Team Guide"
        sub="What's expected of each role, the shelter's rules and what to keep in mind on shift. Tap a topic to read it." />
      {msg && <div className={sp.err ? "err" : "flag"}>{msg}</div>}
      {total > 0 && <FilterList rows=".gitem" groups="section.gsec" placeholder="Search the guide" />}
      {total === 0 && <p className="muted" style={{ margin: 0 }}>{admin ? "No entries yet. Add them under each section below, or paste in the org's documents." : "No entries yet. Your Admin is adding them."}</p>}
      {(sections ?? []).map((s) => {
        const mine = (items ?? []).filter((i) => i.section_id === s.id);
        if (!admin && !mine.length) return null;
        return (
          <section key={s.id} id={`s-${s.id}`} className="card list gsec" style={{ scrollMarginTop: 120 }}>
            <div className="row"><h2 className="section-title grow">{s.title}</h2><span className="tag">{mine.length}</span></div>
            {mine.map((i) => (
              <details key={i.id} id={`g-${i.id}`} className="li gitem" data-q={`${s.title} ${i.title} ${i.body}`}>
                <summary><b>{i.title}</b></summary>
                {i.body && <div style={{ whiteSpace: "pre-wrap", marginTop: 6 }}>{i.body}</div>}
                {admin && <details style={{ marginTop: 8 }}>
                  <summary className="muted">Change or remove</summary>
                  <form action={saveItem.bind(null, i.id)} className="stack" style={{ marginTop: 8 }}>
                    <label>Title<input className="input" name="title" defaultValue={i.title} maxLength={160} required /></label>
                    <label>Text<textarea className="input" name="body" defaultValue={i.body} maxLength={20000} rows={8} /></label>
                    <div className="row"><button className="btn primary small">Save</button><button className="btn small danger" formAction={removeItem.bind(null, i.id)}>Remove</button></div>
                  </form>
                </details>}
              </details>
            ))}
            {admin && !mine.length && <p className="muted" style={{ margin: 0 }}>Nothing here yet.</p>}
            {admin && <details className="li">
              <summary className="muted">+ Add an entry to {s.title}</summary>
              <form action={addItem.bind(null, s.id)} className="stack" style={{ marginTop: 8 }}>
                <label>Title<input className="input" name="title" maxLength={160} required placeholder="e.g. Arriving for your shift" /></label>
                <label>Text<textarea className="input" name="body" maxLength={20000} rows={8} placeholder="Type or paste the text" /></label>
                <button className="btn primary small">Add entry</button>
              </form>
            </details>}
            {admin && <details className="li">
              <summary className="muted">Rename or remove this section</summary>
              <form action={renameSection.bind(null, s.id)} className="row" style={{ marginTop: 8 }}>
                <input className="input grow" name="title" defaultValue={s.title} maxLength={120} required aria-label="Section name" />
                <button className="btn small">Rename</button>
                <button className="btn small danger" formAction={removeSection.bind(null, s.id)}>Remove</button>
              </form>
            </details>}
          </section>
        );
      })}
      {admin && <form action={addSection} className="card row">
        <input className="input grow" name="title" maxLength={120} required placeholder="New section, e.g. Emergency procedures" aria-label="New section" />
        <button className="btn small">Add section</button>
      </form>}
    </>
  );
}

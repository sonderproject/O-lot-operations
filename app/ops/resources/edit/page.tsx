import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import FilterList from "@/components/ops/FilterList";
import PageHead from "@/components/ui/PageHead";
import { LifeBuoy } from "lucide-react";

const UUID = /^[0-9a-f-]{36}$/i;
const clean = (v: FormDataEntryValue | null, max: number) => String(v ?? "").trim().slice(0, max);

function done(msg: string, anchor = ""): never {
  revalidatePath("/ops/resources"); revalidatePath("/ops/resources/edit"); revalidatePath("/directory");
  redirect(`/ops/resources/edit?${msg}${anchor ? `#${anchor}` : ""}`);
}

async function saveItem(id: string, fd: FormData) {
  "use server";
  await requireAdmin();
  const need = clean(fd.get("need"), 300);
  if (!UUID.test(id) || !need) done("err=need");
  const { error } = await (await supabase()).from("directory_items").update({ need, resource: clean(fd.get("resource"), 2000), keywords: clean(fd.get("keywords"), 300) }).eq("id", id);
  done(error ? "err=save" : "ok=saved", `i-${id}`);
}

async function removeItem(id: string) {
  "use server";
  await requireAdmin();
  if (!UUID.test(id)) done("err=save");
  const { error } = await (await supabase()).from("directory_items").delete().eq("id", id);
  done(error ? "err=save" : "ok=removed");
}

async function addItem(section: string, fd: FormData) {
  "use server";
  await requireAdmin();
  const need = clean(fd.get("need"), 300);
  if (!need) done("err=need", `s-${section}`);
  const sb = await supabase();
  const { data: last } = await sb.from("directory_items").select("sort").eq("section_code", section).order("sort", { ascending: false }).limit(1).maybeSingle();
  const { error } = await sb.from("directory_items").insert({ section_code: section, need, resource: clean(fd.get("resource"), 2000), keywords: clean(fd.get("keywords"), 300), sort: (Number(last?.sort) || 0) + 1 });
  done(error ? "err=save" : "ok=added", `s-${section}`);
}

const MSG: Record<string, string> = { "ok=saved": "Saved.", "ok=removed": "Entry removed.", "ok=added": "Entry added.", "err=need": "Type the need or resource name first.", "err=save": "Couldn't save. Try again." };

export default async function EditDirectory({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const sb = await supabase();
  const [{ data: sections }, { data: items }] = await Promise.all([
    sb.from("directory_sections").select("code,title,kind").order("sort"),
    sb.from("directory_items").select("id,section_code,need,resource,keywords").order("section_code").order("sort").limit(2000),
  ]);
  const msg = sp.err ? MSG[`err=${sp.err}`] : sp.ok ? MSG[`ok=${sp.ok}`] : null;
  return (
    <>
      <PageHead icon={LifeBuoy} area="admin" eyebrow="Admin" title="Edit resources"
        sub="Changes show at once for staff and on the public directory.">
        <Link className="btn small" href="/ops/resources">Back to Resources</Link>
      </PageHead>
      {msg && <div className={sp.err ? "err" : "flag"}>{msg}</div>}
      <FilterList rows=".ditem" groups="section.dsec" placeholder="Search entries" />
      {(sections ?? []).map((s) => (
        <section key={s.code} id={`s-${s.code}`} className="card list dsec" style={{ scrollMarginTop: 120 }}>
          <h2 className="section-title">{s.code}. {s.title}</h2>
          {(items ?? []).filter((i) => i.section_code === s.code).map((i) => (
            <details key={i.id} id={`i-${i.id}`} className="li ditem" data-q={`${i.need} ${i.resource} ${i.keywords}`}>
              <summary><b>{i.need}</b>{i.resource && <span className="muted" style={{ display: "block", fontWeight: 400, fontSize: ".88rem" }}>{i.resource.slice(0, 140)}{i.resource.length > 140 ? "…" : ""}</span>}</summary>
              <form action={saveItem.bind(null, i.id)} className="stack" style={{ marginTop: 8 }}>
                <label>{s.kind === "systems" ? "Resource" : "Need"}<input className="input" name="need" defaultValue={i.need} maxLength={300} required /></label>
                {s.kind !== "checklist" && <label>{s.kind === "systems" ? "Access / purpose" : "Referral resource (phone, address, website)"}<textarea className="input" name="resource" defaultValue={i.resource} maxLength={2000} /></label>}
                <label>Extra search words <span className="muted" style={{ fontWeight: 400 }}>(optional)</span><input className="input" name="keywords" defaultValue={i.keywords} maxLength={300} /></label>
                <div className="row"><button className="btn primary small">Save</button><button className="btn small danger" formAction={removeItem.bind(null, i.id)}>Remove</button></div>
              </form>
            </details>
          ))}
          <details className="li">
            <summary className="muted">+ Add an entry to {s.title}</summary>
            <form action={addItem.bind(null, s.code)} className="stack" style={{ marginTop: 8 }}>
              <label>{s.kind === "systems" ? "Resource" : "Need"}<input className="input" name="need" maxLength={300} required /></label>
              {s.kind !== "checklist" && <label>{s.kind === "systems" ? "Access / purpose" : "Referral resource (phone, address, website)"}<textarea className="input" name="resource" maxLength={2000} /></label>}
              <label>Extra search words <span className="muted" style={{ fontWeight: 400 }}>(optional)</span><input className="input" name="keywords" maxLength={300} /></label>
              <button className="btn primary small">Add entry</button>
            </form>
          </details>
        </section>
      ))}
    </>
  );
}

import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import type { Field } from "@/lib/forms";

async function submit(formId: string, fd: FormData) {
  "use server";
  const me = await requireUser();
  const sb = await supabase();
  const { data: form } = await sb.from("forms").select("fields").eq("id", formId).eq("active", true).single();
  if (!form) notFound();
  const answers: Record<string, string | boolean> = {};
  for (const f of form.fields as Field[]) {
    if (f.type === "checkbox") { answers[f.id] = fd.get(f.id) === "on"; continue; }
    const v = String(fd.get(f.id) ?? "").trim().slice(0, 5000);
    if (f.required && !v) redirect(`/forms/${formId}?missing=1`);
    if (f.type === "choice" && v && !f.options?.includes(v)) redirect(`/forms/${formId}?missing=1`);
    answers[f.id] = v;
  }
  const { data, error } = await sb.from("form_submissions").insert({ form_id: formId, submitted_by: me.id, answers }).select("id").single();
  if (error || !data) redirect(`/forms/${formId}?missing=1`);
  redirect(`/submissions/${data.id}?sent=1`);
}

export default async function FillForm({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ missing?: string }> }) {
  await requireUser();
  const { id } = await params;
  const { missing } = await searchParams;
  const sb = await supabase();
  const { data: form } = await sb.from("forms").select("id,title,description,fields,active").eq("id", id).single();
  if (!form || !form.active) notFound();
  return (
    <>
      <div><div className="eyebrow">Form</div><h1 className="page-title">{form.title}</h1>{form.description && <p className="muted">{form.description}</p>}</div>
      {missing && <div className="err">Please fill in every required field.</div>}
      <form action={submit.bind(null, id)} className="card">
        {(form.fields as Field[]).map((f) => (
          f.type === "checkbox" ? <label key={f.id} className="check"><input type="checkbox" name={f.id} />{f.label}</label> :
          <label key={f.id}>{f.label}{f.required && <span className="muted"> (required)</span>}
            {f.type === "textarea" ? <textarea name={f.id} required={f.required} /> :
             f.type === "choice" ? <select name={f.id} required={f.required} defaultValue=""><option value="" disabled>Choose…</option>{f.options?.map((o) => <option key={o}>{o}</option>)}</select> :
             <input className="input" name={f.id} type={f.type === "date" ? "date" : "text"} required={f.required} />}
          </label>
        ))}
        <button className="btn primary">Submit</button>
      </form>
    </>
  );
}

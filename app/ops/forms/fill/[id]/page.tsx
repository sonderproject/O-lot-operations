import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import ClientPicker from "@/components/ops/ClientPicker";
import { fillNotice } from "@/lib/ops/notice-actions";
import { AUTO_KEYS, FIELD_LABEL, cleanFields, typedBoxes } from "@/lib/ops/notices";
import { addDays, shelterNow } from "@/lib/ops/time";

// Fill in a notice (owner, 2026-12-17): pick the client, type the reason, print, sign by hand.
// TOS notices: Admin only (the database hides them from everyone else, so this page 404s for them).
const ERR: Record<string, string> = {
  client: "Pick the client from the roster.", file: "Couldn't fill this PDF. Ask an Admin to check the template.",
  save: "Couldn't save the filled copy. Try again.", gone: "This notice isn't available.",
};

export default async function FillNotice({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; pid?: string }> }) {
  await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sb = await supabase();
  const [{ data: t }, { data: people }, { data: tents }] = await Promise.all([
    sb.from("files").select("id,name,mime,category,fields,deadline_days").eq("id", id).eq("kind", "template").maybeSingle(),
    sb.from("participants").select("id,full_name,uid,tent_id").eq("active", true),
    sb.from("tents").select("id,code"),
  ]);
  if (!t || !["notice", "tos"].includes(t.category)) notFound();
  const fields = cleanFields(t.fields);
  const code = new Map((tents ?? []).map((x) => [x.id, x.code]));
  const roster = (people ?? []).map((p) => ({ id: p.id, name: p.full_name, uid: p.uid ?? "", tent: code.get(p.tent_id ?? "") ?? "" }))
    .sort((a, b) => a.tent.localeCompare(b.tent, undefined, { numeric: true }) || a.name.localeCompare(b.name));
  const today = shelterNow().day;
  const auto = [...new Set(fields.filter((f) => AUTO_KEYS.includes(f.k)).map((f) => FIELD_LABEL[f.k].replace(" (you)", "")))];
  const hasDue = fields.some((f) => f.k === "due") || t.deadline_days != null;
  const title = t.name.replace(/\.pdf$/i, "");
  return (
    <>
      <div><Link href="/ops/forms" className="muted">‹ Forms</Link><h1 className="page-title">{title}</h1>
        {t.category === "tos" && <span className="tag late">Admin only</span>}</div>
      {sp.err && <div className="err">{ERR[sp.err] ?? "Something went wrong."}</div>}
      {t.mime !== "application/pdf" ? <div className="flag">This notice isn&apos;t a PDF, so it can&apos;t be filled in here. Print it blank from Forms, or ask an Admin to upload it as a PDF.</div>
      : !fields.length ? <div className="flag">No fill-in spots yet. An Admin places them on the Admin panel (Documents → Fill-in spots). <a href={`/ops/files/${t.id}?for=print`} target="_blank" rel="noopener">Print it blank</a></div>
      : <form action={fillNotice.bind(null, t.id)} className="card stack">
          <div className="stack" style={{ gap: 4 }}><b style={{ fontSize: ".9rem" }}>Client</b><ClientPicker roster={roster} defaultPid={roster.some((p) => p.id === sp.pid) ? sp.pid : ""} rosterOnly /></div>
          {auto.length > 0 && <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>Filled in for you: {auto.join(", ")}.</p>}
          {typedBoxes(fields).map((b) => (
            <label key={b.key}>{b.label}
              {b.long ? <textarea className="input" name={`v:${b.key}`} rows={3} maxLength={1000} required={b.key === "reason"} />
                : <input className="input" name={`v:${b.key}`} maxLength={200} required={b.key === "reason"} autoComplete="off" />}
            </label>
          ))}
          <div className="grid2">
            <label>Date served<input className="input" type="date" name="served" defaultValue={today} required /></label>
            {hasDue && <label>Due date<input className="input" type="date" name="due" defaultValue={t.deadline_days != null ? addDays(today, t.deadline_days) : ""} /></label>}
          </div>
          {hasDue && <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>The due date shows on Today until someone marks it done.</p>}
          <button className="btn primary">Fill in and print</button>
          <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>Opens the filled notice to print and sign. A copy is saved on the client&apos;s file{t.category === "tos" ? " (Admins only)" : ""}.</p>
        </form>}
    </>
  );
}

import Link from "next/link";
import FilterList from "@/components/ops/FilterList";
import { canHandoff, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { deleteFile, renameFile } from "@/lib/ops/files-actions";
import Uploader from "@/components/ops/Uploader";
import ExportLinks from "@/components/ops/ExportLinks";
import { FormButtons } from "@/components/ops/FormButtons";
import { cleanFields } from "@/lib/ops/notices";

export default async function Forms() {
  const me = await requireUser();
  const lead = canHandoff(me);
  const admin = me.role === "admin";
  const sb = await supabase();
  const [{ data: sites }, { data: files }] = await Promise.all([
    sb.from("sites").select("code,name,active").order("sort"),
    sb.from("files").select("id,name,mime,created_at,uploaded_by,category,fields").eq("kind", "template").order("name"),
  ]);
  const notices = (files ?? []).filter((f) => f.category === "notice" || f.category === "tos").sort((a, b) => Number(b.category === "tos") - Number(a.category === "tos") || a.name.localeCompare(b.name));
  const forms = (files ?? []).filter((f) => f.category === "form" || f.category === "other");
  return (
    <>
      <h1 className="page-title">Forms</h1>
      <FilterList rows=".card.list > .li" groups="section.card.list" placeholder="Search forms" />
      <section className="card list">
        <h2 className="section-title">Daily wellness roster</h2>
        <p className="muted" style={{ margin: 0 }}>Today&apos;s tents and names, ready to print for the round.</p>
        {(sites ?? []).filter((s) => s.active).map((s) => (
          <div key={s.code} className="li row">
            <b className="grow">{s.name}</b>
            <Link className="btn small" href={`/ops/forms/roster?site=${s.code}&round=am`}>Morning</Link>
            <Link className="btn small" href={`/ops/forms/roster?site=${s.code}&round=pm`}>Evening</Link>
          </div>
        ))}
      </section>

      <section className="card list">
        <h2 className="section-title">Notices</h2>
        <p className="muted" style={{ margin: 0 }}>Pick the client, type the reason, then print and sign. A copy goes on the client&apos;s file.{admin ? " TOS / exit notices are Admin only." : ""}</p>
        {notices.map((f) => {
          const fill = f.mime === "application/pdf" && cleanFields(f.fields).length > 0;
          return (
            <div key={f.id} className="li">
              <div className="row"><b className="grow">{f.name}</b>{f.category === "tos" && <span className="tag late">Admin only</span>}</div>
              <div className="row" style={{ gap: 8 }}>
                {fill && <Link className="btn small primary" href={`/ops/forms/fill/${f.id}`}>Fill in &amp; print</Link>}
                <FormButtons id={f.id} name={f.name} mime={f.mime} />
              </div>
            </div>
          );
        })}
        {notices.length === 0 && <p className="muted" style={{ margin: 0 }}>No notices yet.{admin ? " Add them on the Admin panel." : ""}</p>}
        {admin && <Link className="btn small" href="/ops/admin#documents">Manage on the Admin panel</Link>}
      </section>

      <section className="card list">
        <h2 className="section-title">Blank forms</h2>
        <p className="muted" style={{ margin: 0 }}>Forms to print. PDF, Word or a photo, up to 10 MB. Upload PDFs so Print opens them right away.</p>
        {forms.map((f) => (
          <div key={f.id} className="li">
            <a href={`/ops/files/${f.id}`}>{f.name}</a>
            <div className="row" style={{ gap: 8 }}>
              <FormButtons id={f.id} name={f.name} mime={f.mime} />
              {(lead || f.uploaded_by === me.id) && <form action={deleteFile.bind(null, f.id)} style={{ marginLeft: "auto" }}><button className="btn small danger">Remove</button></form>}
            </div>
            {lead && <details>
              <summary className="muted" style={{ fontSize: ".85rem" }}>Change</summary>
              <div className="stack" style={{ marginTop: 6 }}>
                <form action={renameFile.bind(null, f.id)} className="row">
                  <input className="input grow" name="name" defaultValue={f.name} maxLength={160} required aria-label="Form name" />
                  <button className="btn small primary">Rename</button>
                </form>
                <Uploader kind="template" replaceId={f.id} label="Replace with a new file" />
              </div>
            </details>}
          </div>
        ))}
        {forms.length === 0 && <p className="muted">No forms uploaded yet.</p>}
        <div className="li"><Uploader kind="template" label="Upload a blank form" /></div>
        <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>Signed or filled forms for a client go on their tent page, under &quot;Signed forms&quot;.</p>
      </section>

      <section className="card list">
        <h2 className="section-title">Reference</h2>
        <Link className="li" href="/ops/forms/reference#suspensions">Suspension policy (behavior, examples, timeframe)</Link>
        <Link className="li" href="/ops/forms/reference#post">Post quick reference (micro-services, Clarity categories, sample notes)</Link>
      </section>

      <section className="card stack">
        <h2 className="section-title">Export everything</h2>
        <p className="muted" style={{ margin: 0 }}>Roster, wellness checks (last 30 days), every tracker, supplies and tasks in one file, one sheet each. Exports are logged.</p>
        <span className="row"><a className="btn small" href="/ops/export?list=all&format=xlsx">Excel</a><a className="btn small" href="/ops/export?list=all&format=pdf">PDF</a></span>
        <div className="row"><span className="muted" style={{ fontSize: ".85rem" }}>Single lists:</span></div>
        <ExportLinks list="wellness" label="Wellness checks" />
        <ExportLinks list="supplies" label="Supplies" />
        <ExportLinks list="tasks" label="Tasks" />
      </section>
    </>
  );
}

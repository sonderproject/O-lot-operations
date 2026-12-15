"use client";
import { useMemo, useState } from "react";
import { Search, Printer } from "lucide-react";
import { buildIndex, search, type DirItem, type DirSection } from "@/lib/fuzzy";
import Linkify from "@/components/Linkify";
import { hasLinks } from "@/lib/linkify";

export default function DirectoryBrowser({ sections, items }: { sections: (DirSection & { kind: string; footer: string })[]; items: DirItem[] }) {
  const [q, setQ] = useState("");
  const index = useMemo(() => buildIndex(items, sections), [items, sections]);
  const hits = useMemo(() => search(index, q), [index, q]);
  const title = new Map(sections.map((s) => [s.code, s.title]));
  const foot = new Map(sections.map((s) => [s.code, s.footer]));
  const searching = q.trim().length > 0;
  const closest = hits.length > 0 && hits[0].score < 0.75;

  return (
    <>
      <div className="row no-print">
        <label className="grow" style={{ position: "relative" }}>
          <span className="eyebrow">Search the directory</span>
          <Search size={16} style={{ position: "absolute", left: 12, bottom: 14, color: "var(--muted)" }} />
          <input className="input" style={{ paddingLeft: 36 }} value={q} onChange={(e) => setQ(e.target.value)} type="search"
            placeholder="Try: food, ID, dentist, rent, veteran…" autoComplete="off" autoCorrect="off" spellCheck={false} />
        </label>
        <button className="btn small" onClick={() => window.print()}><Printer size={14} style={{ verticalAlign: -2 }} /> Print</button>
      </div>

      {searching ? (
        <section className="stack">
          {hits.length === 0 && <div className="card muted">Nothing close to &ldquo;{q}&rdquo;. Try a shorter or different word, like &ldquo;housing&rdquo; or &ldquo;health&rdquo;.</div>}
          {closest && <div className="flag">No exact match. Here are the closest results.</div>}
          <div className="card list">
            {hits.map(({ item }) => (
              <div key={item.id} className="li">
                <div className="row"><b className="grow">{item.need}</b>
                  <a className="tag" href={`#sec-${item.section_code}`} onClick={() => setQ("")}>{item.section_code.match(/^\d$/) ? "" : item.section_code + ". "}{title.get(item.section_code)}</a></div>
                {item.resource && <span><Linkify text={item.resource} /></span>}
                {(() => { const f = foot.get(item.section_code); return f && hasLinks(f) ? <span className="muted" style={{ fontSize: ".9rem" }}><Linkify text={f} /></span> : null; })()}
              </div>
            ))}
          </div>
        </section>
      ) : (
        <>
          <nav className="row no-print" aria-label="Sections">
            {sections.map((s) => <a key={s.code} className="tag" href={`#sec-${s.code}`}>{/^\d$/.test(s.code) ? s.code : s.code + "."} {s.title}</a>)}
          </nav>
          {sections.map((s) => {
            const rows = items.filter((i) => i.section_code === s.code);
            return (
              <section key={s.code} id={`sec-${s.code}`} className="stack" style={{ scrollMarginTop: 70 }}>
                <h2 className="section-title">{/^\d$/.test(s.code) ? `${s.code}. ` : `${s.code}. `}{s.title}</h2>
                <div className="card">
                  {s.kind === "checklist"
                    ? <ul className="checks">{rows.map((r) => <li key={r.id}><label className="check"><input type="checkbox" />{r.need}</label></li>)}</ul>
                    : <div className="dtable">
                        <div className="dh">{s.kind === "systems" ? "Resource" : "Identified need"}</div>
                        <div className="dh">{s.kind === "systems" ? "Access / purpose" : "Referral resource"}</div>
                        {rows.map((r) => (<><div key={r.id + "n"} className="dn">{r.need}</div><div key={r.id + "r"}><Linkify text={r.resource} /></div></>))}
                      </div>}
                  {s.footer && <p className="muted" style={{ margin: 0, fontSize: ".9rem" }}><Linkify text={s.footer} /></p>}
                </div>
              </section>
            );
          })}
        </>
      )}
    </>
  );
}

"use client";
import Link from "next/link";
import { useState } from "react";

// "Did they get one already?": type a name or bed and see everything that person was given.
// Matching happens on the phone, so names never go into a URL.

export type LookupPerson = { key: string; name: string; uid: string; tent: string; tentId: string | null; items: { label: string; date: string }[] };

export default function ItemLookup({ people }: { people: LookupPerson[] }) {
  const [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = !words.length ? [] : people.filter((p) => {
    const s = `${p.name} ${p.uid} ${p.tent} ${p.tent.replace(/^V-/, "")}`.toLowerCase();
    return words.every((w) => s.includes(w));
  }).slice(0, 10);
  return (
    <div className="stack" style={{ gap: 8 }}>
      <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a name, bed or UID" aria-label="Look up what a client got" autoComplete="off" enterKeyHint="search" />
      {words.length > 0 && hits.length === 0 && <p className="muted" style={{ margin: 0 }}>No one matches.</p>}
      {hits.map((p) => (
        <div key={p.key} className="li row" style={{ flexDirection: "row", flexWrap: "nowrap", alignItems: "flex-start" }}>
          <span className="tentcode">{p.tent || "—"}</span>
          <div className="grow stack" style={{ gap: 4, minWidth: 0 }}>
            {p.tentId ? <Link href={`/ops/tents/${p.tentId}`}><b>{p.name}</b></Link> : <b>{p.name}</b>}
            <div className="chips">
              {p.items.map((i, n) => <span key={n} className="chip">{i.label} · {i.date}</span>)}
              {p.items.length === 0 && <span className="muted">Nothing given yet.</span>}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

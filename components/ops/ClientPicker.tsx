"use client";
import { useMemo, useState } from "react";

export type PickPerson = { id: string; name: string; tent: string; uid: string };

/**
 * Type two letters of a name, a tent or a UID and tap the person (2026-12-17: seamless input).
 * Sends `pid`; "Not on the roster" opens name + UID boxes instead. Matching happens on the phone.
 */
export default function ClientPicker({ roster, defaultPid = "", rosterOnly = false }: { roster: PickPerson[]; defaultPid?: string; rosterOnly?: boolean }) {
  const [pid, setPid] = useState(defaultPid);
  const [q, setQ] = useState("");
  const [outside, setOutside] = useState(false);
  const picked = roster.find((p) => p.id === pid);
  const show = (t: string) => t.replace(/^V-/, "");
  const hits = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return roster.filter((p) => { const s = `${p.name} ${p.tent} ${show(p.tent)} ${p.uid}`.toLowerCase(); return words.every((w) => s.includes(w)); }).slice(0, 8);
  }, [q, roster]);

  return (
    <div className="picker">
      <input type="hidden" name="pid" value={outside ? "" : pid} />
      {picked && !outside ? (
        <div className="picked">
          <span className="grow"><b>{picked.name}</b><span className="muted"> · {picked.tent ? `Tent ${show(picked.tent)}` : "No tent"}{picked.uid ? ` · UID ${picked.uid}` : ""}</span></span>
          <button type="button" className="btn small" onClick={() => { setPid(""); setQ(""); }}>Change</button>
        </div>
      ) : outside ? (
        <div className="stack" style={{ gap: 8 }}>
          <div className="grid2">
            <input className="input" name="client_name" maxLength={160} placeholder="Full name" aria-label="Full name" autoComplete="off" required />
            <input className="input" name="uid" maxLength={60} placeholder="Clarity UID" aria-label="Clarity UID" autoComplete="off" />
          </div>
          <button type="button" className="linkbtn" onClick={() => setOutside(false)}>Pick someone on the roster instead</button>
        </div>
      ) : (
        <>
          <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a name, tent or UID" aria-label="Find the client" autoComplete="off" />
          {hits.length > 0 && <div className="pick-list" role="listbox">{hits.map((p) => (
            <button type="button" key={p.id} role="option" aria-selected={false} className="pick-item" onClick={() => setPid(p.id)}>
              <b>{p.name}</b><span className="muted">{p.tent ? `Tent ${show(p.tent)}` : "No tent"}{p.uid ? ` · UID ${p.uid}` : ""}</span>
            </button>
          ))}</div>}
          {q.trim() && hits.length === 0 && <p className="muted" style={{ margin: 0 }}>No one on the roster matches.</p>}
          {!rosterOnly && <button type="button" className="linkbtn" onClick={() => setOutside(true)}>Someone not on the roster</button>}
        </>
      )}
    </div>
  );
}

"use client";
import { useState } from "react";
import Link from "next/link";
import type { MapCell } from "@/lib/ops/map-layout";

export type TentInfo = { id: string; status: "open" | "offline"; animals: number; people: { name: string; uid: string; streak: number }[] };

/** The site laid out like the roster's Map tab. Tap a tent to see who's in it. */
export default function SiteMap({ cells, info }: { cells: MapCell[]; info: Record<string, TentInfo> }) {
  const [sel, setSel] = useState<string | null>(null);
  const [size, setSize] = useState(40);
  const state = (code: string) => {
    const t = info[code];
    if (!t) return "none";
    if (t.status === "offline") return "offline";
    if (!t.people.length) return "vacant";
    const s = Math.max(...t.people.map((p) => p.streak));
    return s >= 3 ? "alert" : s >= 2 ? "flag" : "occupied";
  };
  const cur = sel ? info[sel] : null;
  return (
    <div className="stack">
      <div className="row">
        <div className="legend grow" style={{ justifyContent: "flex-start", flexWrap: "wrap" }}>
          <span><i className="dot m-occupied" />Occupied</span><span><i className="dot m-vacant" />Vacant</span>
          <span><i className="dot m-offline" />Offline</span><span><i className="dot m-flag" />2 missed</span><span><i className="dot m-alert" />3+ missed</span>
        </div>
        <button type="button" className="btn small" onClick={() => setSize((s) => Math.max(28, s - 6))} aria-label="Zoom out">−</button>
        <button type="button" className="btn small" onClick={() => setSize((s) => Math.min(72, s + 6))} aria-label="Zoom in">+</button>
      </div>
      <div className="mapwrap">
        <div className="map" style={{ gridAutoColumns: `${size}px`, gridAutoRows: `${size}px`, fontSize: size < 36 ? ".62rem" : ".72rem" }}>
          {cells.map(([r, c, code]) => (
            <button key={code} type="button" className={`mcell m-${state(code)}${sel === code ? " sel" : ""}`} style={{ gridRow: r + 1, gridColumn: c + 1 }}
              onClick={() => setSel(sel === code ? null : code)} aria-label={`Tent ${code}`} aria-pressed={sel === code}>
              {code.replace(/^V-/, "")}{info[code]?.animals ? <small>🐾</small> : null}
            </button>
          ))}
        </div>
      </div>
      {sel && (
        <div className="card mappop" role="status">
          <div className="row">
            <b className="grow">Tent {sel}{cur?.status === "offline" ? " · Offline" : ""}{cur?.animals ? ` · ${cur.animals} animal${cur.animals > 1 ? "s" : ""}` : ""}</b>
            <button type="button" className="btn small" onClick={() => setSel(null)}>Close</button>
          </div>
          {!cur && <span className="muted">This tent isn&apos;t in the app.</span>}
          {cur && !cur.people.length && <span className="muted">{cur.status === "offline" ? "Offline." : "Vacant."}</span>}
          {cur?.people.map((p) => (
            <div key={p.name + p.uid}>{p.name} <span className="muted">· {p.uid || "No UID"}</span>{p.streak >= 2 && <span className={`tag ${p.streak >= 3 ? "urgent" : "warn"}`} style={{ marginLeft: 6 }}>{p.streak} missed</span>}</div>
          ))}
          {cur && <Link className="btn small" href={`/ops/tents/${cur.id}`}>Open tent</Link>}
        </div>
      )}
    </div>
  );
}

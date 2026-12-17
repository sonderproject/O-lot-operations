"use client";
import { useState } from "react";
import Link from "next/link";
import type { MapCell } from "@/lib/ops/map-layout";
import { tentState, type TentState } from "@/lib/ops/tent-state";

export type TentInfo = {
  id: string; status: "open" | "offline"; animals: number; needs_cleanout: boolean; needs_replacement: boolean;
  people: { name: string; uid: string; streak: number }[];
};

const LABEL: Record<TentState, string> = { occupied: "Occupied", ready: "Ready for intake", flagged: "Needs work", offline: "Offline" };
const MARK: Record<TentState, string> = { occupied: "", ready: "R", flagged: "", offline: "X" };

/** The site drawn like the roster's Map tab: same rows and columns, Excel's colors, "1 P / 1 A" per tent. Tap a tent to see who's in it. */
export default function SiteMap({ cells, info, title, date }: { cells: MapCell[]; info: Record<string, TentInfo>; title: string; date: string }) {
  const [sel, setSel] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const stateOf = (code: string): TentState | "none" => {
    const t = info[code];
    return t ? tentState(t, t.people.length) : "none";
  };
  const missed = (code: string) => Math.max(0, ...(info[code]?.people.map((p) => p.streak) ?? []));
  const count: Record<string, number> = { occupied: 0, ready: 0, flagged: 0, offline: 0, people: 0, animals: 0 };
  for (const [, , code] of cells) {
    const s = stateOf(code);
    if (s !== "none") count[s]++;
    count.people += info[code]?.people.length ?? 0;
    count.animals += info[code]?.animals ?? 0;
  }
  const cur = sel ? info[sel] : null;
  const w = Math.round(52 * zoom), h = Math.round(46 * zoom);
  return (
    <div className="stack">
      <div className="sheet-head">
        <div className="grow"><b>{title}</b><span>Date: {date}</span></div>
        <button type="button" className="btn small" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(1)))} aria-label="Zoom out">−</button>
        <button type="button" className="btn small" onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.2).toFixed(1)))} aria-label="Zoom in">+</button>
      </div>
      <div className="mlegend">
        <span><i className="sw m-occupied" />Occupied <b>{count.occupied}</b></span>
        <span><i className="sw m-ready" />Ready <b>{count.ready}</b></span>
        <span><i className="sw m-flagged" />Clean-out / replace <b>{count.flagged}</b></span>
        <span><i className="sw m-offline" />Offline <b>{count.offline}</b></span>
        <span><i className="mdot m2" />2 missed</span><span><i className="mdot m3" />3+ missed</span>
        <span className="muted">{count.people} P · {count.animals} A</span>
      </div>
      <div className="mapwrap">
        <div className="map" style={{ gridAutoColumns: `${w}px`, gridAutoRows: `${h}px`, fontSize: `${Math.max(0.55, 0.72 * zoom).toFixed(2)}rem` }}>
          {cells.map(([r, c, code]) => {
            const s = stateOf(code), t = info[code], m = missed(code);
            const n = t?.people.length ?? 0;
            return (
              <button key={code} type="button" className={`mcell m-${s}${sel === code ? " sel" : ""}`} style={{ gridRow: r + 1, gridColumn: c + 1 }}
                onClick={() => setSel(sel === code ? null : code)} aria-label={`Tent ${code}, ${s === "none" ? "not in the app" : LABEL[s]}`} aria-pressed={sel === code}>
                <b>{code.replace(/^V-/, "")}</b>
                {n > 0 && <span>{n} P</span>}
                {t?.animals ? <span>{t.animals} A</span> : null}
                {s !== "none" && MARK[s] && !n && <span className="mk">{MARK[s]}</span>}
                {s === "flagged" && <span className="mk">{t?.needs_replacement ? "Repl" : "Clean"}</span>}
                {s === "occupied" && (t?.needs_cleanout || t?.needs_replacement) && <i className="mwrench" title="Needs work" />}
                {m >= 2 && <i className={`mdot ${m >= 3 ? "m3" : "m2"}`} />}
              </button>
            );
          })}
        </div>
      </div>
      {sel && (
        <div className="card mappop" role="status">
          <div className="row">
            <b className="grow">Tent {sel}</b>
            <button type="button" className="btn small" onClick={() => setSel(null)}>Close</button>
          </div>
          {!cur && <span className="muted">This tent isn&apos;t in the app.</span>}
          {cur && (
            <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
              <span className={`tag${stateOf(sel) === "ready" ? " ok" : ""}`}>{LABEL[stateOf(sel) as TentState]}</span>
              {cur.needs_cleanout && <span className="tag warn">Needs clean-out</span>}
              {cur.needs_replacement && <span className="tag warn">Needs replacement</span>}
              {cur.animals > 0 && <span className="tag">{cur.animals} animal{cur.animals > 1 ? "s" : ""}</span>}
            </div>
          )}
          {cur?.people.map((p) => (
            <div key={p.name + p.uid}>{p.name} <span className="muted">· {p.uid || "No UID"}</span>{p.streak >= 2 && <span className={`tag ${p.streak >= 3 ? "urgent" : "warn"}`} style={{ marginLeft: 6 }}>{p.streak} missed</span>}</div>
          ))}
          {cur && <Link className="btn small" href={`/ops/tents/${cur.id}`}>Open tent</Link>}
        </div>
      )}
    </div>
  );
}

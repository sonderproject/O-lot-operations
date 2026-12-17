"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import type { MapCell } from "@/lib/ops/map-layout";
import { tentNumbers, type SheetSpec } from "@/lib/ops/map-sheet";
import { tentState, type TentState } from "@/lib/ops/tent-state";

export type TentInfo = {
  id: string; status: "open" | "offline"; animals: number; needs_cleanout: boolean; needs_replacement: boolean;
  people: { name: string; uid: string; streak: number }[];
};

const LABEL: Record<TentState, string> = { occupied: "Occupied", ready: "Ready for intake", flagged: "Needs work", offline: "Not operational" };

/** The site drawn like the roster's Excel Map tab: same places, numbers, colors and "1 P / 1 A" lines. Tap a tent to see who's in it. */
export default function SiteMap({ cells, info, sheet, date }: { cells: MapCell[]; info: Record<string, TentInfo>; sheet: SheetSpec; date: string }) {
  const [sel, setSel] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1.15);
  const wrap = useRef<HTMLDivElement>(null);
  const stateOf = (code: string): TentState | "none" => { const t = info[code]; return t ? tentState(t, t.people.length) : "none"; };
  const missed = (code: string) => Math.max(0, ...(info[code]?.people.map((p) => p.streak) ?? []));
  const nums = tentNumbers(cells.map((c) => c[2]), sheet.firstNo);
  const count: Record<string, number> = { occupied: 0, ready: 0, flagged: 0, offline: 0, people: 0, animals: 0 };
  for (const [, , code] of cells) {
    const s = stateOf(code);
    if (s !== "none") count[s]++;
    count.people += info[code]?.people.length ?? 0;
    count.animals += info[code]?.animals ?? 0;
  }
  const { crop } = sheet;
  const px = (v: number) => `${(v * zoom).toFixed(1)}px`;
  const at = (x: number, y: number, w: number, h: number) => ({ left: px(x - crop.x), top: px(y - crop.y), width: px(w), height: px(h) });
  const fit = () => { const w = wrap.current?.clientWidth; if (w) setZoom(Math.max(0.3, +((w - 4) / crop.w).toFixed(2))); };
  const cur = sel ? info[sel] : null;

  const lines = (code: string): [string, string] => {
    const s = stateOf(code), t = info[code];
    if (s === "ready") return ["R", "R"];
    if (s === "offline" || s === "none") return ["X", "X"];
    if (s === "flagged") return [t?.needs_cleanout ? "CO" : "RP", t?.needs_cleanout && t?.needs_replacement ? "RP" : "X"];
    return [`${t!.people.length} P`, t!.animals ? `${t.animals} A` : ""];
  };

  return (
    <div className="stack">
      <div className="maphead">
        <b className="grow">O-Lot Safe Sleeping Map</b>
        <button type="button" className="btn small" onClick={fit}>Fit</button>
        <button type="button" className="btn small" onClick={() => setZoom((z) => Math.max(0.3, +(z - 0.15).toFixed(2)))} aria-label="Zoom out">−</button>
        <button type="button" className="btn small" onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))} aria-label="Zoom in">+</button>
      </div>
      <div className="mlegend">
        <span><i className="sw m-occupied" />Occupied <b>{count.occupied}</b></span>
        <span><i className="sw m-ready" />Ready <b>{count.ready}</b></span>
        <span><i className="sw m-flagged" />Clean-out / replace <b>{count.flagged}</b></span>
        <span><i className="sw m-offline" />Not operational <b>{count.offline}</b></span>
        <span className="muted">{count.people} P · {count.animals} A</span>
      </div>
      <div className="mapwrap" ref={wrap}>
        <div className="xsheet" style={{ width: px(crop.w), height: px(crop.h), fontSize: px(sheet.font) }}>
          <div className="xtitle" style={{ ...at(107, 108, 151, 50), fontSize: px(13) }}><b>{sheet.title}</b><b>Date: {date}</b></div>
          {sheet.landmarks.map((l, i) => (
            <div key={i} className="xland" style={{ ...at(l.x, l.y, l.w, l.h), fontSize: px(10), background: l.fill, borderColor: l.border ?? "#3a3a3a" }}>{l.label}</div>
          ))}
          {sheet.fires.map(([x, y], i) => <div key={i} className="xfire" style={{ ...at(x - 19, y - 17, 38, 33), fontSize: px(9) }}><svg viewBox="0 0 38 33" aria-hidden="true"><polygon points="19,1.5 37,31.5 1,31.5" fill="#ffff00" stroke="#1f3864" strokeWidth="1.6" /></svg><span>Fire</span></div>)}
          {sheet.blank?.cols.map((c) => <div key={c} className="xblank" style={at(sheet.x0 + c * sheet.col, sheet.blank!.y, sheet.col, sheet.tent)} />)}
          {cells.map(([r, c, code]) => {
            const s = stateOf(code), t = info[code], m = missed(code);
            const x = sheet.x0 + c * sheet.col, y = sheet.rows[r];
            const [l2, l3] = lines(code);
            return (
              <div key={code}>
                <div className="xno" style={{ ...at(x, y, sheet.col, sheet.label), fontSize: px(9) }}>{nums.get(code)}</div>
                <button type="button" className={`xcell m-${s}${sel === code ? " sel" : ""}`} style={at(x, y + sheet.label, sheet.col, sheet.tent)}
                  onClick={() => setSel(sel === code ? null : code)} aria-label={`Tent ${code}, ${s === "none" ? "not in the app" : LABEL[s]}`} aria-pressed={sel === code}>
                  <b>{code}</b><span>{l2}</span><span>{l3}</span>
                  {s === "occupied" && (t?.needs_cleanout || t?.needs_replacement) && <i className="mwrench" title="Needs clean-out or replacement" />}
                  {m >= 2 && <i className={`mdot ${m >= 3 ? "m3" : "m2"}`} />}
                </button>
              </div>
            );
          })}
        </div>
        <div className="xfoot" style={{ width: px(crop.w), fontSize: px(12) }}>
          <span>P: # of People<br />A: # of Animals</span>
          <span style={{ textAlign: "center" }}>X: Not Operational<br /><b>Not to Scale</b></span>
          <span style={{ textAlign: "right" }}>R: Ready<br />CO / RP: Needs clean-out / replacement</span>
        </div>
      </div>
      <div className="mlegend">
        <span><i className="mdot m2" />2 missed checks</span><span><i className="mdot m3" />3+ missed</span>
        <span><i className="mwrench" style={{ position: "static" }} />Occupied, needs clean-out or replacement</span>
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

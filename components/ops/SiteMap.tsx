"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { moveClient } from "@/lib/ops/move-actions";
import {
  ArrowLeft, ArrowRight, Ban, BatteryCharging, Bike, Briefcase, CalendarDays, Check, Cigarette, ClipboardList, Coffee,
  Droplets, FireExtinguisher, Building2, Lock, Fullscreen, Maximize2, Minimize2, Moon, Package, Sun, PawPrint, Toilet, User, Utensils, Wrench, Zap, ZoomIn, ZoomOut,
} from "lucide-react";
import type { MapCell } from "@/lib/ops/map-layout";
import { tentNumbers, type SheetSpec } from "@/lib/ops/map-sheet";
import { tentState, type TentState } from "@/lib/ops/tent-state";
import { useTheme } from "@/lib/ui/theme";

export type TentInfo = {
  id: string; status: "open" | "offline"; animals: number; needs_cleanout: boolean; needs_replacement: boolean;
  people: { id: string; name: string; uid: string; streak: number }[];
};
export type MoveTarget = { id: string; code: string; site: string; n: number };

type Icon = typeof Bike;
const ICONS: Record<string, Icon> = {
  bike: Bike, toilet: Toilet, left: ArrowLeft, right: ArrowRight, package: Package, charging: BatteryCharging, coffee: Coffee,
  office: Building2, water: Droplets, clipboard: ClipboardList, lock: Lock, dining: Utensils, briefcase: Briefcase, zap: Zap, smoking: Cigarette,
};
const LABEL: Record<TentState, string> = { occupied: "Occupied", ready: "Ready for intake", flagged: "Needs work", offline: "Not operational" };

/** The site laid out exactly like the roster's Map tab, drawn as a modern site plan. Tap a tent to see who's in it. */
export default function SiteMap({ cells, info, sheet, date, targets = [] }: { cells: MapCell[]; info: Record<string, TentInfo>; sheet: SheetSpec; date: string; targets?: MoveTarget[] }) {
  const [sel, setSel] = useState<string | null>(null);
  // Move a client from the pop-up (owner, 2026-12-18): Move -> pick a bed -> Move here.
  const router = useRouter();
  const [moving, setMoving] = useState<string | null>(null);
  const [to, setTo] = useState("");
  const [moveMsg, setMoveMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => { setMoving(null); setTo(""); setMoveMsg(null); }, [sel]);
  const doMove = (pid: string, name: string) => start(async () => {
    const dest = targets.find((t) => t.id === to);
    const r = await moveClient(pid, to).catch(() => ({ ok: false, err: "No signal. Try again." }));
    if (r.ok) { setMoving(null); setTo(""); setMoveMsg({ ok: true, text: `${name} moved to Bed ${dest?.code ?? ""}.` }); router.refresh(); }
    else setMoveMsg({ ok: false, text: r.err ?? "Couldn't move them. Try again." });
  });
  const [zoom, setZoom] = useState(1.15);
  const [theme, toggleTheme] = useTheme(); // the app's one Light / Dark setting (owner, 2026-12-17)
  const dark = theme === "dark";
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!full) return;
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    window.addEventListener("keydown", esc);
    return () => { document.body.style.overflow = old; window.removeEventListener("keydown", esc); };
  }, [full]);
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
  const z = (v: number) => v * zoom;
  const px = (v: number) => `${z(v).toFixed(1)}px`;
  const at = (x: number, y: number, w: number, h: number) => ({ left: px(x - crop.x), top: px(y - crop.y), width: px(w), height: px(h) });
  const icon = (n: number) => Math.max(7, Math.round(z(n)));
  const fit = () => { const w = wrap.current?.clientWidth; if (w) setZoom(Math.max(0.3, +((w - 24) / crop.w).toFixed(2))); };
  const step = (d: number) => setZoom((v) => Math.min(2.4, Math.max(0.3, +(v + d).toFixed(2))));
  const cur = sel ? info[sel] : null;
  const gap = 1.6; // space between tiles, in sheet pixels

  const body = (code: string) => {
    const s = stateOf(code), t = info[code];
    if (s === "ready") return <span className="xl"><Check size={icon(11)} strokeWidth={3.2} aria-hidden /></span>;
    if (s === "offline" || s === "none") return <span className="xl"><Ban size={icon(8.5)} strokeWidth={2.5} aria-hidden /></span>;
    if (s === "flagged") return <span className="xl">{t?.needs_cleanout ? "CO" : "RP"}</span>;
    return (
      <>
        <span className="xl"><User size={icon(8.5)} strokeWidth={2.5} aria-hidden />{t!.people.length}</span>
        {t!.animals > 0 && <span className="xl xa"><PawPrint size={icon(8.5)} strokeWidth={2.5} aria-hidden />{t!.animals}</span>}
      </>
    );
  };

  return (
    <div className={`xmap stack${dark ? " xdark" : ""}${full ? " xfull" : ""}`} role={full ? "dialog" : undefined} aria-label={full ? "Site map, full screen" : undefined}>
      <div className="xbar">
        <div className="xstats">
          <span><i className="sw s-occupied" />Occupied <b>{count.occupied}</b></span>
          <span><i className="sw s-ready" />Ready <b>{count.ready}</b></span>
          <span><i className="sw s-flagged" />Clean-out / replace <b>{count.flagged}</b></span>
          <span><i className="sw s-offline" />Not operational <b>{count.offline}</b></span>
          <span className="xstat-soft"><User size={13} aria-hidden /> <b>{count.people}</b> <PawPrint size={13} aria-hidden /> <b>{count.animals}</b></span>
        </div>
        <div className="xzoom" role="group" aria-label="Zoom">
          <button type="button" onClick={() => step(-0.15)} aria-label="Zoom out"><ZoomOut size={17} /></button>
          <button type="button" onClick={fit} aria-label="Fit to screen"><Maximize2 size={16} /><span>Fit</span></button>
          <button type="button" onClick={() => step(0.15)} aria-label="Zoom in"><ZoomIn size={17} /></button>
        </div>
        <div className="xzoom" role="group" aria-label="View">
          <button type="button" onClick={toggleTheme} aria-pressed={dark}>{dark ? <Sun size={16} /> : <Moon size={16} />}<span>{dark ? "Light mode" : "Dark mode"}</span></button>
          <button type="button" onClick={() => setFull((f) => !f)} aria-pressed={full}>{full ? <Minimize2 size={16} /> : <Fullscreen size={16} />}<span>{full ? "Close" : "Full screen"}</span></button>
        </div>
      </div>

      <div className="mapwrap" ref={wrap}>
        <div className="xsheet" style={{ width: px(crop.w), height: px(crop.h), fontSize: px(sheet.font) }}>
          <div className="xtitle" style={{ ...at(100, 104, 158, 56), borderRadius: px(10) }}>
            <b style={{ fontSize: px(16) }}>{sheet.title}</b>
            <span style={{ fontSize: px(10.5) }}><CalendarDays size={icon(10)} aria-hidden />{date}</span>
          </div>
          {sheet.landmarks.map((l, i) => {
            const I = ICONS[l.icon];
            const tall = l.h > l.w * 1.4;
            return (
              <div key={i} className={`xland k-${l.kind}`} style={{ ...at(l.x + gap, l.y + gap, l.w - gap * 2, l.h - gap * 2), fontSize: px(l.w < 70 ? 8.6 : 9.6), borderRadius: px(7), flexDirection: l.h < 45 || (l.kind === "nav" && !tall) ? "row" : "column" }}>
                {I && <I size={icon(l.kind === "nav" ? 11 : 13)} strokeWidth={2} aria-hidden />}
                <span>{l.label}</span>
              </div>
            );
          })}
          {sheet.fires.map(([x, y], i) => (
            <div key={i} className="xfire" title="Fire safety" aria-label="Fire safety" style={at(x - 11, y - 11, 22, 22)}>
              <FireExtinguisher size={icon(12)} strokeWidth={2.2} aria-hidden />
            </div>
          ))}
          {sheet.blank?.cols.map((c) => <div key={c} className="xblank" style={{ ...at(sheet.x0 + c * sheet.col + gap, sheet.blank!.y + gap, sheet.col - gap * 2, sheet.tent - gap * 2), borderRadius: px(4) }} />)}
          {cells.map(([r, c, code]) => {
            const s = stateOf(code), t = info[code], m = missed(code);
            const x = sheet.x0 + c * sheet.col, y = sheet.rows[r];
            return (
              <div key={code}>
                <div className="xno" style={{ ...at(x, y, sheet.col, sheet.label), fontSize: px(7.8) }}>{nums.get(code)}</div>
                <button type="button" className={`xcell s-${s}${sel === code ? " sel" : ""}`}
                  style={{ ...at(x + gap, y + sheet.label + gap * 0.5, sheet.col - gap * 2, sheet.tent - gap * 1.5), borderRadius: px(4.5) }}
                  onClick={() => setSel(sel === code ? null : code)} aria-label={`Bed ${code}, ${s === "none" ? "not in the app" : LABEL[s]}`} aria-pressed={sel === code}>
                  <b>{code.replace(/^V-/, "")}</b>
                  {body(code)}
                  {s === "occupied" && (t?.needs_cleanout || t?.needs_replacement) && <i className="xwork" title="Needs clean-out or replacement"><Wrench size={icon(6.5)} strokeWidth={3} aria-hidden /></i>}
                  {m >= 2 && <i className={`xmiss ${m >= 3 ? "m3" : "m2"}`} title={`${m} missed checks`} />}
                </button>
              </div>
            );
          })}
        </div>
        <div className="xfoot" style={{ width: px(crop.w) }}>
          <span><User size={13} aria-hidden /> people</span><span><PawPrint size={13} aria-hidden /> animals</span>
          <span><Check size={13} aria-hidden /> ready</span><span><Ban size={13} aria-hidden /> not operational</span>
          <span><Wrench size={13} aria-hidden /> CO clean-out · RP replacement</span>
          <span><i className="xmiss m2 static" /> 2 missed</span><span><i className="xmiss m3 static" /> 3+ missed</span>
          <span><FireExtinguisher size={13} aria-hidden /> fire safety</span>
          <span className="muted">Not to scale</span>
        </div>
      </div>

      {sel && (
        <div className="card mappop" role="status">
          <div className="row">
            <b className="grow">Bed {sel}</b>
            <button type="button" className="btn small" onClick={() => setSel(null)}>Close</button>
          </div>
          {!cur && <span className="muted">This bed isn&apos;t in the app.</span>}
          {cur && (
            <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
              <span className={`tag${stateOf(sel) === "ready" ? " ok" : ""}`}>{LABEL[stateOf(sel) as TentState]}</span>
              {cur.needs_cleanout && <span className="tag warn">Needs clean-out</span>}
              {cur.needs_replacement && <span className="tag warn">Needs replacement</span>}
              {cur.animals > 0 && <span className="tag">{cur.animals} animal{cur.animals > 1 ? "s" : ""}</span>}
            </div>
          )}
          {moveMsg && <div className={moveMsg.ok ? "flag" : "err"} role="status">{moveMsg.text}</div>}
          {cur?.people.map((p) => (
            <div key={p.id} className="stack" style={{ gap: 6 }}>
              <div className="row" style={{ gap: 8 }}>
                <span className="grow">{p.name} <span className="muted">· {p.uid || "No UID"}</span>{p.streak >= 2 && <span className={`tag ${p.streak >= 3 ? "urgent" : "warn"}`} style={{ marginLeft: 6 }}>{p.streak} missed</span>}</span>
                {moving !== p.id && <button type="button" className="btn small" onClick={() => { setMoving(p.id); setTo(""); setMoveMsg(null); }}>Move</button>}
              </div>
              {moving === p.id && (
                <div className="row movepick" style={{ gap: 6 }}>
                  <select className="input grow" value={to} onChange={(e) => setTo(e.target.value)} aria-label={`Move ${p.name} to bed`}>
                    <option value="">Pick a bed</option>
                    {[...new Set(targets.map((t) => t.site))].map((site) => (
                      <optgroup key={site} label={site}>
                        {targets.filter((t) => t.site === site && t.id !== cur.id).map((t) => <option key={t.id} value={t.id}>{t.code}{t.n ? ` (${t.n} in it)` : " (vacant)"}</option>)}
                      </optgroup>
                    ))}
                  </select>
                  <button type="button" className="btn small primary" disabled={!to || pending} onClick={() => doMove(p.id, p.name)}>{pending ? "Moving…" : "Move here"}</button>
                  <button type="button" className="btn small" disabled={pending} onClick={() => setMoving(null)}>Cancel</button>
                </div>
              )}
            </div>
          ))}
          {cur && <Link className="btn small" href={`/ops/tents/${cur.id}`}>Open bed</Link>}
        </div>
      )}
    </div>
  );
}

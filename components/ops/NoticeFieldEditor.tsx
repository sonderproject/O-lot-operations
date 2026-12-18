"use client";
import { useEffect, useRef, useState } from "react";
import { saveNoticeFields } from "@/lib/ops/notice-actions";
import { FIELD_LABEL, type FieldKey, type NoticeField } from "@/lib/ops/notices";

// Admin: place the fill-in spots on a PDF notice (owner, 2026-12-17). Pick what goes there, tap the
// page where the text should start (the line it sits on), drag to adjust. The PDF itself never changes.
type View = { width: number; height: number; scale: number; toPdf: (x: number, y: number) => [number, number]; toView: (x: number, y: number) => [number, number] };
const KEYS = Object.keys(FIELD_LABEL) as FieldKey[];

export default function NoticeFieldEditor({ id, initial }: { id: string; initial: NoticeField[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [views, setViews] = useState<View[]>([]);
  const [fields, setFields] = useState<NoticeField[]>(initial);
  const [tool, setTool] = useState<FieldKey>("name");
  const [label, setLabel] = useState("Details");
  const [size, setSize] = useState(11);
  const [sel, setSel] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>("Loading the PDF…");
  const [dirty, setDirty] = useState(false);
  const drag = useRef<{ i: number; dx: number; dy: number; page: number; moved: boolean } | null>(null);
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const docRef = useRef<unknown>(null);

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
        const res = await fetch(`/ops/files/${id}?for=edit`, { cache: "no-store" });
        if (!res.ok) throw new Error("fetch");
        const doc = await pdfjs.getDocument({ data: new Uint8Array(await res.arrayBuffer())}).promise;
        docRef.current = doc;
        const width = Math.min(900, box.current?.clientWidth ?? 600);
        const vs: View[] = [];
        for (let n = 1; n <= Math.min(doc.numPages, 20); n++) {
          const page = await doc.getPage(n);
          const scale = width / page.getViewport({ scale: 1 }).width;
          const vp = page.getViewport({ scale });
          vs.push({ width: vp.width, height: vp.height, scale,
            toPdf: (x, y) => vp.convertToPdfPoint(x, y) as [number, number], toView: (x, y) => vp.convertToViewportPoint(x, y) as [number, number] });
        }
        if (dead) return;
        setViews(vs);
        setMsg(null);
      } catch { if (!dead) setMsg("Couldn't open this PDF."); }
    })();
    return () => { dead = true; };
  }, [id]);

  // Draw each page once its canvas is on screen.
  useEffect(() => {
    const doc = docRef.current as { getPage: (n: number) => Promise<{ getViewport: (o: { scale: number }) => unknown; render: (o: unknown) => { promise: Promise<void> } }> } | null;
    if (!doc || !views.length) return;
    views.forEach(async (v, i) => {
      const c = canvases.current[i];
      if (!c) return;
      const page = await doc.getPage(i + 1);
      const ratio = window.devicePixelRatio || 1;
      const vp = page.getViewport({ scale: v.scale * ratio });
      c.width = v.width * ratio; c.height = v.height * ratio;
      await page.render({ canvas: c, viewport: vp }).promise;
    });
  }, [views]);

  const change = (f: NoticeField[]) => { setFields(f); setDirty(true); };
  const place = (page: number, e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.page) return;
    const r = e.currentTarget.getBoundingClientRect();
    const [x, y] = views[page].toPdf(e.clientX - r.left, e.clientY - r.top);
    const f: NoticeField = { k: tool, page, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, size, ...(tool === "text" ? { label: label.trim().slice(0, 40) || "Details" } : {}), ...(tool === "reason" || tool === "text" ? { w: 300 } : {}) };
    change([...fields, f]);
    setSel(fields.length);
  };
  const down = (i: number, e: React.PointerEvent<HTMLSpanElement>) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    drag.current = { i, dx: e.clientX - r.left, dy: e.clientY - r.bottom, page: fields[i].page, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
    setSel(i);
  };
  const move = (e: React.PointerEvent<HTMLSpanElement>) => {
    const d = drag.current;
    if (!d) return;
    const pageEl = e.currentTarget.parentElement!;
    const r = pageEl.getBoundingClientRect();
    const [x, y] = views[d.page].toPdf(e.clientX - r.left - d.dx, e.clientY - r.top - d.dy);
    d.moved = true;
    change(fields.map((f, j) => (j === d.i ? { ...f, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 } : f)));
  };
  const up = () => { drag.current = null; };
  const s = sel != null ? fields[sel] : null;
  const edit = (patch: Partial<NoticeField>) => sel != null && change(fields.map((f, j) => (j === sel ? { ...f, ...patch } : f)));
  const save = async () => {
    setMsg("Saving…");
    const r = await saveNoticeFields(id, JSON.stringify(fields));
    setMsg(r.ok ? "Saved. Staff can fill this notice in from Forms." : "Couldn't save. Try again.");
    if (r.ok) setDirty(false);
  };

  return (
    <div className="stack">
      <div className="card stack fe-tools">
        <div className="grid2">
          <label>Place this<select className="input" value={tool} onChange={(e) => setTool(e.target.value as FieldKey)}>
            {KEYS.map((k) => <option key={k} value={k}>{FIELD_LABEL[k]}</option>)}</select></label>
          <label>Text size<select className="input" value={size} onChange={(e) => setSize(Number(e.target.value))}>
            {[8, 9, 10, 11, 12, 14, 16].map((n) => <option key={n} value={n}>{n} pt</option>)}</select></label>
        </div>
        {tool === "text" && <label>Name of the box (staff see this when filling)<input className="input" value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} /></label>}
        <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>Tap the page where the text should start, on the line it sits on. Drag a spot to move it.</p>
        {s && <div className="row fe-sel">
          <b className="grow">{s.k === "text" ? s.label : FIELD_LABEL[s.k]} · page {s.page + 1}</b>
          <select className="input" style={{ width: "auto" }} value={s.size} onChange={(e) => edit({ size: Number(e.target.value) })} aria-label="Text size">
            {[8, 9, 10, 11, 12, 14, 16].map((n) => <option key={n} value={n}>{n} pt</option>)}</select>
          <label className="check"><input type="checkbox" checked={!!s.w} onChange={(e) => edit({ w: e.target.checked ? 300 : undefined })} /> Wraps</label>
          {s.w && <input className="input" style={{ width: 90 }} type="number" min={40} max={600} value={s.w} onChange={(e) => edit({ w: Math.max(40, Number(e.target.value) || 300) })} aria-label="Width in points" />}
          <button type="button" className="btn small danger" onClick={() => { change(fields.filter((_, j) => j !== sel)); setSel(null); }}>Remove</button>
        </div>}
        <div className="row">
          <button type="button" className="btn primary" onClick={save} disabled={!dirty}>Save spots</button>
          <span className="muted">{fields.length} spot{fields.length === 1 ? "" : "s"}{dirty ? " · not saved yet" : ""}</span>
          {msg && <span role="status" className="muted">{msg}</span>}
        </div>
      </div>
      <div ref={box} className="fe-pages">
        {views.map((v, i) => (
          <div key={i} className="fe-page" data-page={i} style={{ width: v.width, height: v.height }} onClick={(e) => place(i, e)}>
            <canvas ref={(el) => { canvases.current[i] = el; }} style={{ width: v.width, height: v.height }} data-page={i} />
            {fields.map((f, j) => {
              if (f.page !== i) return null;
              const [x, y] = v.toView(f.x, f.y);
              const px = f.size * v.scale;
              return (
                <span key={j} className={`fe-spot${sel === j ? " on" : ""}`} style={{ left: x, top: y - px * 1.15, fontSize: px, width: f.w ? f.w * v.scale : undefined }}
                  onPointerDown={(e) => down(j, e)} onPointerMove={move} onPointerUp={up} onClick={(e) => e.stopPropagation()}>
                  {f.k === "text" ? f.label : FIELD_LABEL[f.k].replace(" (you)", "")}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

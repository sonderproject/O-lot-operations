"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, Undo2 } from "lucide-react";
import { addOne, giveItem, undoGive, type Given } from "@/lib/ops/item-actions";

// The digital version of the paper sign-out sheet: the roster in bed order, one tap per person.

export type SheetRow = { key: string; pid: string | null; name: string; uid: string; tent: string; site: string; given: Given | null };
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const VIEWS = [["need", "Still needs"], ["got", "Got one"], ["all", "Everyone"]] as const;

export default function ItemSheet({ listId, rows, closed }: { listId: string; rows: SheetRow[]; closed: boolean }) {
  const router = useRouter();
  const [changed, setChanged] = useState<Record<string, Given | null>>({});
  const [view, setView] = useState<(typeof VIEWS)[number][0]>(closed ? "got" : "all");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<{ key: string; msg: string } | null>(null);
  const [, start] = useTransition();
  const given = (r: SheetRow) => (r.key in changed ? changed[r.key] : r.given);

  const run = (r: SheetRow, call: () => Promise<{ ok: boolean; msg?: string; given?: Given | null }>, next?: Given) => {
    if (busy) return;
    setBusy(r.key); setErr(null);
    start(async () => {
      const res = await call().catch(() => ({ ok: false, msg: "Didn't save. Check your signal and tap again.", given: undefined }));
      if (res.ok) {
        const value = next ?? res.given;
        if (value !== undefined) setChanged((c) => ({ ...c, [r.key]: value }));
        router.refresh();
      } else setErr({ key: r.key, msg: res.msg ?? "Didn't save." });
      setBusy(null);
    });
  };

  const got = rows.filter((r) => given(r)).length;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows.filter((r) => {
    // Searching looks at everyone, whatever tab is open.
    if (words.length) { const s = `${r.name} ${r.uid} ${r.tent} ${r.tent.replace(/^V-/, "")}`.toLowerCase(); return words.every((w) => s.includes(w)); }
    return view === "all" || (view === "got" ? !!given(r) : !given(r) && !!r.pid);
  });
  const sites = [...new Set(shown.map((r) => r.site))];

  return (
    <>
      <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, bed or UID" aria-label="Search name, bed or UID" autoComplete="off" enterKeyHint="search" />
      <div className="row" role="group" aria-label="Who to show" style={{ gap: 6 }}>
        {VIEWS.map(([k, label]) => (
          <button key={k} type="button" className={`btn small${view === k ? " primary" : ""}`} aria-pressed={view === k} onClick={() => setView(k)}>
            {label} ({k === "got" ? got : k === "need" ? rows.filter((r) => r.pid && !given(r)).length : rows.length})
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="muted">{words.length ? "No one matches." : view === "need" ? "Everyone on the roster has one." : "No one yet."}</p>}
      {sites.map((site) => (
        <section key={site} className="card list">
          <h2 className="section-title">{site}</h2>
          {shown.filter((r) => r.site === site).map((r) => {
            const g = given(r);
            return (
              <div key={r.key} className="li row" style={{ flexDirection: "row", flexWrap: "nowrap", alignItems: "center" }}>
                <span className="tentcode">{r.tent || "—"}</span>
                <div className="grow stack" style={{ gap: 2, minWidth: 0 }}>
                  <b>{r.name}</b>
                  {g && <span className="muted" style={{ fontSize: ".85rem" }}><span className="tag ok">Got {g.qty > 1 ? g.qty : "one"}</span> {when(g.at)} · {g.by}</span>}
                  {err?.key === r.key && <span className="err" role="alert" style={{ fontSize: ".85rem" }}>{err.msg}</span>}
                </div>
                {!g && r.pid && !closed && (
                  <button type="button" className="btn small primary" disabled={busy === r.key} onClick={() => run(r, () => giveItem(listId, r.pid!))}><Check size={14} aria-hidden="true" /> Give</button>
                )}
                {g && !closed && <>
                  <button type="button" className="btn small" disabled={busy === r.key} aria-label={`Give ${r.name} another one`} onClick={() => run(r, () => addOne(g.id, g.qty + 1), { ...g, qty: g.qty + 1 })}><Plus size={14} aria-hidden="true" />1</button>
                  <button type="button" className="btn small" disabled={busy === r.key} aria-label={`Undo for ${r.name}`} onClick={() => run(r, () => undoGive(g.id))}><Undo2 size={14} aria-hidden="true" /></button>
                </>}
              </div>
            );
          })}
        </section>
      ))}
    </>
  );
}

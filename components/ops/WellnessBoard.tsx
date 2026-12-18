"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Check, ChevronsDown, Eye, EyeOff, Lock, UserX, CheckCheck, ListChecks, Undo2, X } from "lucide-react";
import { saveCheck, saveCheckNote, setChecks } from "@/lib/ops/wellness-actions";
import { dequeue, enqueue, onQueueChange, readQueue } from "@/lib/ops/offline-queue";

type Status = "present" | "not_present" | "locked";
export type WRow = { pid: string; tent: string; group: string; name: string; uid: string; streak: number; status: Status | null; note: string };
const LABEL: Record<Status, string> = { present: "Here", not_present: "Not here", locked: "Locked" };

/**
 * The wellness round (owner, 2026-12-18: "a lot of clients to check every morning, make it as easy as
 * possible"). One tap per person saves in the background; "All here" marks everyone left in a row as
 * Here in one tap; "Select several" picks whole rows or people and sets them all at once; every bulk
 * change can be undone for a few seconds; "Hide checked" shrinks the list; "Next" jumps to who's left.
 */
export default function WellnessBoard({ rows: initial, day, round }: { rows: WRow[]; day: string; round: string }) {
  const [st, setSt] = useState<Record<string, Status | null>>(() => Object.fromEntries(initial.map((r) => [r.pid, r.status])));
  const [hide, setHide] = useState(false);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [err, setErr] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [undo, setUndo] = useState<{ label: string; prior: { pid: string; status: Status | null }[] } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (undoTimer.current) clearTimeout(undoTimer.current); }, []);
  // Taps saved on this phone with no signal show as made until they're sent.
  useEffect(() => {
    const mine = readQueue().filter((x) => x.k === "w" && x.day === day && x.round === round);
    if (mine.length) setSt((m) => ({ ...m, ...Object.fromEntries(mine.map((x) => [x.k === "w" ? x.pid : "", x.k === "w" ? (x.status as Status | null) : null])) }));
  }, [day, round]);
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    const c = () => setWaiting(readQueue().filter((x) => x.k === "w").length);
    c(); return onQueueChange(c);
  }, []);
  // No signal (the request never reached the server): keep the tap on the phone and send it later.
  const keep = (list: { pid: string; status: Status | null }[]) => enqueue(list.map((e) => ({ k: "w" as const, pid: e.pid, day, round, status: e.status, at: Date.now() })));
  // Saved directly: drop any older copy still waiting on the phone, so it can't overwrite this later.
  const sentNow = (pids: string[]) => dequeue(pids.map((pid) => ({ k: "w" as const, pid, day, round, status: null, at: Date.now() })));
  const [, start] = useTransition();
  const groups = useMemo(() => [...new Set(initial.map((r) => r.group))], [initial]);
  const total = initial.length;
  const vals = Object.values(st);
  const n = { present: vals.filter((v) => v === "present").length, not_present: vals.filter((v) => v === "not_present").length, locked: vals.filter((v) => v === "locked").length };
  const done = n.present + n.not_present + n.locked;
  const left = total - done;

  const pick = (r: WRow, s: Status) => {
    const before = st[r.pid];
    if (before === s || busy[r.pid]) return;
    setSt((m) => ({ ...m, [r.pid]: s })); setErr(null);
    setBusy((b) => ({ ...b, [r.pid]: true }));
    start(async () => {
      const res = await saveCheck(r.pid, day, round, s).catch(() => null);
      setBusy((b) => ({ ...b, [r.pid]: false }));
      if (!res) { keep([{ pid: r.pid, status: s }]); return; }
      sentNow([r.pid]);
      if (!res.ok) { setSt((m) => ({ ...m, [r.pid]: before })); setErr(`Bed ${r.tent} didn't save. Refresh the page and tap again.`); }
    });
  };

  // Many at once: save, then offer Undo for 12 seconds (no "are you sure?" pop-ups).
  const applyMany = (ids: string[], s: Status, label: string) => {
    if (!ids.length) return;
    const prior = ids.map((pid) => ({ pid, status: st[pid] ?? null }));
    setSt((m) => ({ ...m, ...Object.fromEntries(ids.map((id) => [id, s])) })); setErr(null);
    start(async () => {
      const res = await setChecks(ids.map((pid) => ({ pid, status: s })), day, round).catch(() => null);
      if (!res) keep(ids.map((pid) => ({ pid, status: s })));
      else sentNow(ids);
      if (res && !res.ok) { setSt((m) => ({ ...m, ...Object.fromEntries(prior.map((p) => [p.pid, p.status])) })); setErr("That didn't save. Check your signal and try again."); return; }
      if (undoTimer.current) clearTimeout(undoTimer.current);
      setUndo({ label, prior });
      undoTimer.current = setTimeout(() => setUndo(null), 12000);
    });
  };
  const undoLast = () => {
    if (!undo) return;
    const { prior } = undo;
    setUndo(null);
    setSt((m) => ({ ...m, ...Object.fromEntries(prior.map((p) => [p.pid, p.status])) }));
    start(async () => {
      const res = await setChecks(prior, day, round).catch(() => null);
      if (!res) { keep(prior); return; }
      sentNow(prior.map((p) => p.pid));
      if (!res.ok) setErr("Undo didn't go through. Change those people one by one, or ask a lead.");
    });
  };
  const restHere = (g: string) => {
    const ids = initial.filter((r) => r.group === g && !st[r.pid]).map((r) => r.pid);
    applyMany(ids, "present", `${ids.length} in Row ${g} marked Here`);
  };
  const toggleSel = (pid: string) => setSel((x) => { const n = new Set(x); if (n.has(pid)) n.delete(pid); else n.add(pid); return n; });
  const selectRow = (g: string) => setSel((x) => {
    const ids = initial.filter((r) => r.group === g).map((r) => r.pid);
    const all = ids.every((id) => x.has(id));
    const n = new Set(x); ids.forEach((id) => (all ? n.delete(id) : n.add(id))); return n;
  });
  const applySel = (s: Status) => { const ids = [...sel]; applyMany(ids, s, `${ids.length} marked ${LABEL[s]}`); setSel(new Set()); };

  const next = () => {
    const el = [...document.querySelectorAll<HTMLElement>(".wrow:not(.done)")].find((x) => !x.hidden && x.offsetParent !== null);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.querySelector<HTMLButtonElement>(".wbtn")?.focus({ preventScroll: true });
  };

  const missedList = initial.filter((r) => st[r.pid] === "not_present");
  const lockedList = initial.filter((r) => st[r.pid] === "locked");

  return (
    <div className={`wboard${hide ? " hide-done" : ""}`}>
      <div className="wbar no-print" role="status" aria-live="polite">
        <div className="row" style={{ gap: 8 }}>
          <b className="wcount">{done}<span className="muted"> / {total}</span></b>
          <span className="grow wsplit">
            <span className="wpill present"><Check size={13} aria-hidden="true" />{n.present}</span>
            <span className="wpill not_present"><UserX size={13} aria-hidden="true" />{n.not_present}</span>
            <span className="wpill locked"><Lock size={13} aria-hidden="true" />{n.locked}</span>
          </span>
          <button type="button" className={`btn small${selecting ? " on" : ""}`} onClick={() => { setSelecting((v) => !v); setSel(new Set()); }} aria-pressed={selecting}><ListChecks size={15} aria-hidden="true" /> {selecting ? "Done selecting" : "Select several"}</button>
          <button type="button" className="btn small" onClick={() => setHide((h) => !h)} aria-pressed={hide}>{hide ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />} {hide ? "Show all" : "Hide checked"}</button>
          {left > 0 && <button type="button" className="btn small primary" onClick={next}><ChevronsDown size={15} aria-hidden="true" /> Next</button>}
        </div>
        <div className="meter" aria-hidden="true">
          <i className="present" style={{ width: `${total ? (n.present / total) * 100 : 0}%` }} />
          <i className="not_present" style={{ width: `${total ? (n.not_present / total) * 100 : 0}%` }} />
          <i className="locked" style={{ width: `${total ? (n.locked / total) * 100 : 0}%` }} />
        </div>
        {selecting && <p className="wtip">Tap people or &quot;Select row&quot;, then choose Here, Not here or Locked at the bottom.</p>}
        {waiting > 0 && <p className="wqueued">Weak signal: {waiting} saved on this phone. They send by themselves when the signal is back.</p>}
        {err && <div className="err" style={{ marginTop: 6 }}>{err}</div>}
      </div>

      {total > 0 && left === 0 && (
        <section className="card wdone">
          <div className="row"><CheckCheck size={22} aria-hidden="true" /><b className="grow">Round complete. Everyone is checked.</b></div>
        </section>
      )}

      {groups.map((g) => {
        const list = initial.filter((r) => r.group === g);
        const rest = list.filter((r) => !st[r.pid]).length;
        return (
          <section key={g} id={`row-${g}`} className={`card list wgroup${rest ? "" : " rowdone"}`} style={{ scrollMarginTop: 140 }}>
            <div className="row whead">
              <h2 className="section-title grow">Row {g}</h2>
              <span className={`tag ${rest ? "soon" : "ok"}`}>{rest ? `${rest} left` : "Done"}</span>
              {selecting
                ? <button type="button" className="btn small" onClick={() => selectRow(g)}>{list.every((r) => sel.has(r.pid)) ? "Unselect row" : "Select row"}</button>
                : rest > 0 && <button type="button" className="btn small primary-soft" onClick={() => restHere(g)}><CheckCheck size={15} aria-hidden="true" /> {rest === list.length ? "All here" : `Rest here (${rest})`}</button>}
            </div>
            {list.map((r) => <Row key={r.pid} r={r} s={st[r.pid]} busy={!!busy[r.pid]} pick={pick} day={day} round={round} selecting={selecting} selected={sel.has(r.pid)} toggle={toggleSel} />)}
          </section>
        );
      })}

      {selecting && sel.size > 0 && (
        <div className="wact" role="region" aria-label="Set selected people">
          <b className="wact-n">{sel.size} selected</b>
          {(["present", "not_present", "locked"] as Status[]).map((k) => (
            <button key={k} type="button" className={`wbtn on ${k}`} onClick={() => applySel(k)}>{LABEL[k]}</button>
          ))}
          <button type="button" className="btn small" onClick={() => setSel(new Set())} aria-label="Clear selection"><X size={15} aria-hidden="true" /></button>
        </div>
      )}
      {undo && (
        <div className="wundo" role="status">
          <span className="grow">{undo.label}.</span>
          <button type="button" className="btn small" onClick={undoLast}><Undo2 size={15} aria-hidden="true" /> Undo</button>
        </div>
      )}

      {(missedList.length > 0 || lockedList.length > 0) && (
        <section className="card list">
          <h2 className="section-title">This round&apos;s follow-ups</h2>
          {missedList.map((r) => <div key={r.pid} className="li row"><span className="tentcode">{r.tent}</span><span className="grow">{r.name}</span><span className={`tag ${r.streak + 1 >= 3 ? "urgent" : r.streak + 1 >= 2 ? "warn" : ""}`}>Not here{r.streak + 1 >= 2 ? ` · ${r.streak + 1} in a row` : ""}</span></div>)}
          {lockedList.map((r) => <div key={r.pid} className="li row"><span className="tentcode">{r.tent}</span><span className="grow">{r.name}</span><span className="tag warn">Locked</span></div>)}
        </section>
      )}
    </div>
  );
}

function Row({ r, s, busy, pick, day, round, selecting, selected, toggle }: { r: WRow; s: Status | null; busy: boolean; pick: (r: WRow, s: Status) => void; day: string; round: string; selecting: boolean; selected: boolean; toggle: (pid: string) => void }) {
  const [note, setNote] = useState(r.note);
  const [saved, setSaved] = useState<"" | "ok" | "err">("");
  const [, start] = useTransition();
  const missed = r.streak + (s === "not_present" && r.status !== "not_present" ? 1 : 0) - (s === "present" && r.status === "not_present" ? 1 : 0);
  return (
    <div className={`li wrow${s ? ` done is-${s}` : ""}${selected ? " sel" : ""}`} data-q={`${r.tent} ${r.name} ${r.uid}`}>
      {selecting ? (
        <button type="button" className="wpick" aria-pressed={selected} onClick={() => toggle(r.pid)}>
          <span className={`wbox${selected ? " on" : ""}`} aria-hidden="true">{selected && <Check size={16} strokeWidth={3} />}</span>
          <span className="tentcode">{r.tent}</span>
          <span className="grow wname"><b>{r.name}</b>{r.uid && <span className="muted"> · {r.uid}</span>}</span>
          {s && <span className={`tag ${s === "present" ? "ok" : s === "locked" ? "warn" : "urgent"}`}>{LABEL[s]}</span>}
        </button>
      ) : <>
      <div className="row" style={{ gap: 10 }}>
        <span className="tentcode">{r.tent}</span>
        <span className="grow wname"><b>{r.name}</b>{r.uid && <span className="muted"> · {r.uid}</span>}
          {r.streak >= 3 ? <span className="tag urgent">{r.streak} missed</span> : r.streak === 2 ? <span className="tag warn">2 missed</span> : null}</span>
      </div>
      <div className="wbtns" role="group" aria-label={`Check for bed ${r.tent}`}>
        {(["present", "not_present", "locked"] as Status[]).map((k) => (
          <button key={k} type="button" className={`wbtn ${k}${s === k ? " on" : ""}`} aria-pressed={s === k} aria-busy={busy} onClick={() => pick(r, k)}>
            {k === "present" ? <Check size={17} aria-hidden="true" /> : k === "not_present" ? <UserX size={17} aria-hidden="true" /> : <Lock size={16} aria-hidden="true" />}{LABEL[k]}
          </button>
        ))}
      </div>
      {s === "not_present" && missed >= 2 && <div className="flag" style={{ marginTop: 6 }}>{missed >= 3 ? `${missed} missed in a row: tell a lead or the program manager.` : "2 missed in a row: flagged."}</div>}
      {s && (
        <details className="wnote">
          <summary className="muted">{note ? "Edit tent note" : "Add tent note"}</summary>
          <form onSubmit={(e) => { e.preventDefault(); start(async () => { const res = await saveCheckNote(r.pid, day, round, note).catch(() => ({ ok: false })); setSaved(res.ok ? "ok" : "err"); }); }} className="row" style={{ marginTop: 6 }}>
            <input className="input grow" value={note} maxLength={300} onChange={(e) => { setNote(e.target.value); setSaved(""); }} placeholder="Tent condition, e.g. needs a new tarp" />
            <button className="btn small">{saved === "ok" ? "Saved" : "Save"}</button>
          </form>
          {saved === "err" && <div className="err" style={{ marginTop: 6 }}>Didn&apos;t save. Try again.</div>}
          <p className="muted" style={{ margin: "4px 0 0", fontSize: ".8rem" }}>Tent condition only. No health details.</p>
        </details>
      )}
      </>}
    </div>
  );
}

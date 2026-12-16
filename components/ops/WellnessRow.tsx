"use client";
import { useState, useTransition } from "react";

type Status = "present" | "not_present" | "locked";
const LABEL: Record<Status, string> = { present: "Here", not_present: "Not here", locked: "Locked" };

/**
 * One participant on the wellness round. Taps save in the background so the list never jumps
 * back to the top while staff walk the rows.
 */
export default function WellnessRow({ tent, name, uid, streak, initial, initialNote, save, saveNote }: {
  tent: string; name: string; uid: string; streak: number; initial: Status | null; initialNote: string;
  save: (status: Status) => Promise<{ ok: boolean }>;
  saveNote: (note: string) => Promise<{ ok: boolean }>;
}) {
  const [status, setStatus] = useState<Status | null>(initial);
  const [note, setNote] = useState(initialNote);
  const [err, setErr] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);
  const [pending, start] = useTransition();
  const pick = (s: Status) => {
    const before = status;
    setStatus(s); setErr(false);
    start(async () => { const r = await save(s).catch(() => ({ ok: false })); if (!r.ok) { setStatus(before); setErr(true); } });
  };
  const missed = streak + (status === "not_present" && initial !== "not_present" ? 1 : 0) - (status === "present" && initial === "not_present" ? 1 : 0);
  return (
    <div className={`li wrow${status ? " done" : ""}`}>
      <div className="row">
        <span className="tentcode">{tent}</span>
        <span className="grow"><b>{name}</b>{uid && <span className="muted" style={{ fontSize: ".8rem" }}> · {uid}</span>}
          {streak >= 3 ? <span className="tag urgent" style={{ marginLeft: 6 }}>{streak} missed</span> : streak === 2 ? <span className="tag warn" style={{ marginLeft: 6 }}>2 missed</span> : null}</span>
      </div>
      <div className="wbtns" role="group" aria-label={`Check for tent ${tent}`}>
        {(["present", "not_present", "locked"] as Status[]).map((s) => (
          <button key={s} type="button" className={`wbtn ${s}${status === s ? " on" : ""}`} aria-pressed={status === s} disabled={pending} onClick={() => pick(s)}>{LABEL[s]}</button>
        ))}
      </div>
      {err && <div className="err" style={{ marginTop: 6 }}>Didn&apos;t save. Check your signal and tap again.</div>}
      {status === "not_present" && missed >= 2 && <div className="flag" style={{ marginTop: 6 }}>{missed >= 3 ? `${missed} missed in a row: tell a lead or the program manager.` : "2 missed in a row: flagged."}</div>}
      {status && (
        <details style={{ marginTop: 6 }}>
          <summary className="muted" style={{ fontSize: ".85rem" }}>{note ? "Edit tent note" : "Add tent note"}</summary>
          <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await saveNote(note).catch(() => ({ ok: false })); setNoteSaved(r.ok); setErr(!r.ok); }); }} className="row" style={{ marginTop: 6 }}>
            <input className="input grow" value={note} maxLength={300} onChange={(e) => { setNote(e.target.value); setNoteSaved(false); }} placeholder="Tent condition, e.g. needs a new tarp" />
            <button className="btn small" disabled={pending}>{noteSaved ? "Saved" : "Save"}</button>
          </form>
          <p className="muted" style={{ margin: "4px 0 0", fontSize: ".8rem" }}>Tent condition only. No health details.</p>
        </details>
      )}
    </div>
  );
}

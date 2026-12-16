"use client";
import { useState, useTransition } from "react";
import type { Typed } from "@/lib/ops/handoff-actions";
import { EQUIPMENT, type Equipment } from "@/lib/ops/handoff";

/** Handoff fields plus "Generate handoff for Teams": builds the text from the shift's data and the notes typed here. */
export default function HandoffComposer({ generate }: { generate: (day: string, shift: number, typed: Typed) => Promise<{ ok: boolean; text?: string }> }) {
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (form: HTMLFormElement | null) => {
    if (!form) return;
    const fd = new FormData(form);
    const s = (k: string) => String(fd.get(k) ?? "");
    const equipment: Equipment = {};
    for (const e of EQUIPMENT) { const v = s(`eq_${e.key}`); if (v === "in") equipment[e.key] = true; else if (v === "missing") equipment[e.key] = false; }
    setMsg(null);
    start(async () => {
      const r = await generate(s("day"), Number(s("shift")), {
        incidents: s("incidents"), notices: s("notices"), equipment,
        equipmentNote: s("equipment_note"), notes: s("body"), followUps: s("follow_ups"),
      }).catch(() => ({ ok: false as const }));
      if (r.ok && r.text) setText(r.text); else setMsg("Couldn't build the handoff. Check your signal and try again.");
    });
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setMsg("Copied. Paste it into the Teams handoff chat."); }
    catch { setMsg("Couldn't copy automatically. Press and hold in the box, Select all, then Copy."); }
  };
  return (
    <>
      <label>Incidents or events this shift<textarea name="incidents" maxLength={2000} placeholder="What happened, when, who was involved, what was done" /></label>
      <label>Important notices and changes<textarea name="notices" maxLength={2000} placeholder="Schedule changes, deliveries, new rules, anything the next shift must know" style={{ minHeight: 60 }} /></label>
      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend style={{ fontWeight: 600 }}>Equipment check</legend>
        {EQUIPMENT.map((e) => (
          <div key={e.key} className="row" role="radiogroup" aria-label={e.label}>
            <b className="grow">{e.label}</b>
            <label className="check"><input type="radio" name={`eq_${e.key}`} value="in" /> All in</label>
            <label className="check"><input type="radio" name={`eq_${e.key}`} value="missing" /> Missing</label>
          </div>
        ))}
        <input className="input" name="equipment_note" maxLength={500} placeholder="What's missing and who has it, e.g. Radio 3 with night lead" aria-label="Equipment note" />
      </fieldset>
      <label>Other notes<textarea name="body" maxLength={4000} placeholder="Optional" style={{ minHeight: 60 }} /></label>
      <label>Follow-ups for the next shift<textarea name="follow_ups" maxLength={2000} placeholder="Optional" style={{ minHeight: 60 }} /></label>

      <div className="card stack" style={{ background: "var(--bg)" }}>
        <b>Handoff for Teams</b>
        <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>Builds the handoff from wellness checks, tents, roster changes and tasks for the day and shift above, plus what you typed. You can edit it before copying.</p>
        <button type="button" className="btn primary" disabled={pending} onClick={(e) => run(e.currentTarget.form)}>{pending ? "Building…" : text ? "Generate again" : "Generate handoff for Teams"}</button>
        {text && <>
          <textarea className="input" aria-label="Handoff text for Teams" value={text} onChange={(e) => setText(e.target.value)} style={{ minHeight: 320, fontFamily: "ui-monospace, monospace", fontSize: ".85rem" }} />
          <button type="button" className="btn primary" onClick={copy}>Copy for Teams</button>
        </>}
        {msg && <div className={msg.startsWith("Copied") ? "flag" : "err"}>{msg}</div>}
      </div>
    </>
  );
}

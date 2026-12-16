"use client";
import { useState } from "react";

/** Editable note for Clarity plus a Copy button. Each copy is logged (owner's rule). */
export default function ClarityNote({ id, initial, log }: { id: string; initial: string; log: (id: string) => Promise<boolean> }) {
  const [text, setText] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setMsg("Copied. Paste it into Clarity.");
    } catch {
      setMsg("Couldn't copy. Select the text and copy it by hand.");
    }
    log(id).catch(() => {});
  };
  return (
    <div className="stack">
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} aria-label="Note for Clarity" />
      <div className="row">
        <button type="button" className="btn primary small" onClick={copy}>Copy for Clarity</button>
        {text !== initial && <button type="button" className="btn small" onClick={() => setText(initial)}>Reset</button>}
        {msg && <span className="muted" role="status">{msg}</span>}
      </div>
    </div>
  );
}

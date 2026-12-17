"use client";
import { useState } from "react";

const OTHER = "__other__";

/**
 * A dropdown of the usual answers, plus "Other…" to type a new one (2026-12-17: seamless input).
 * The value goes out under `name` either way; an answer that isn't in the list opens as Other.
 */
export default function ChoiceField({ name, options, defaultValue = "", max = 200, label, required }: { name: string; options: string[]; defaultValue?: string; max?: number; label?: string; required?: boolean }) {
  const known = !defaultValue || options.includes(defaultValue);
  const [pick, setPick] = useState(known ? defaultValue : OTHER);
  const [typed, setTyped] = useState(known ? "" : defaultValue);
  const other = pick === OTHER;
  return (
    <span className="choice">
      <select className="input" value={pick} onChange={(e) => setPick(e.target.value)} aria-label={label} required={required && !other}>
        <option value="">—</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
        <option value={OTHER}>Other (type it)…</option>
      </select>
      {other && <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={max} placeholder="Type the answer" aria-label={label ? `${label}, other` : "Other"} autoFocus={known} required={required} />}
      <input type="hidden" name={name} value={other ? typed : pick} />
    </span>
  );
}

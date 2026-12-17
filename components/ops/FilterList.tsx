"use client";
import { useEffect, useState } from "react";

/**
 * Search box for any list (2026-12-17: "everything needs a search function"). Filters the rows
 * inside the element with id `target` (or the whole page) as you type: a row matches on its data-q, or else on its
 * visible text. Groups (`groups` selector) with no matching row hide too. Filtering happens on
 * the phone, so names never go into a URL.
 */
export default function FilterList({ target = "", rows = "[data-q]", groups, placeholder = "Search name, UID or tent" }: { target?: string; rows?: string; groups?: string; placeholder?: string }) {
  const [q, setQ] = useState("");
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    const box = (target ? document.getElementById(target) : null) ?? document.querySelector<HTMLElement>("main.shell");
    if (!box) return;
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    let n = 0;
    box.querySelectorAll<HTMLElement>(rows).forEach((el) => {
      const text = (el.dataset.q ?? el.textContent ?? "").toLowerCase();
      const hit = terms.every((t) => text.includes(t));
      el.hidden = !hit;
      if (hit) n++;
    });
    if (groups) box.querySelectorAll<HTMLElement>(groups).forEach((g) => {
      const all = g.querySelectorAll<HTMLElement>(rows);
      g.hidden = terms.length > 0 && all.length > 0 && [...all].every((el) => el.hidden);
    });
    setShown(terms.length ? n : null);
  }, [q, target, rows, groups]);
  return (
    <div className="row findbar no-print">
      <input className="input grow" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} autoComplete="off" enterKeyHint="search" />
      {shown !== null && <span className="muted">{shown} found</span>}
    </div>
  );
}

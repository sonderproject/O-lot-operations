"use client";
import { useEffect, useState } from "react";

/**
 * Search box that filters rows in the list with the given id (rows carry data-q).
 * Filtering happens on the phone, so names never go into a URL.
 */
export default function FilterList({ target, placeholder = "Search name, UID or tent" }: { target: string; placeholder?: string }) {
  const [q, setQ] = useState("");
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    const box = document.getElementById(target);
    if (!box) return;
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    let n = 0;
    box.querySelectorAll<HTMLElement>("[data-q]").forEach((el) => {
      const hit = terms.every((t) => (el.dataset.q ?? "").includes(t));
      el.hidden = !hit;
      if (hit) n++;
    });
    setShown(terms.length ? n : null);
  }, [q, target]);
  return (
    <div className="row">
      <input className="input grow" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} autoComplete="off" />
      {shown !== null && <span className="muted">{shown} found</span>}
    </div>
  );
}

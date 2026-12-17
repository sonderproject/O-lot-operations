"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Thin bar at the top the moment a link is tapped, until the new page is in (Speed, 2026-12-17).
 * Used instead of a full-page loading screen, which also blanked the page after every save.
 */
export default function NavProgress() {
  const path = usePathname();
  const params = useSearchParams();
  const [busy, setBusy] = useState(false);
  useEffect(() => setBusy(false), [path, params]);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      // Capture phase: page links cancel the click themselves, after this runs.
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest("a");
      if (!a || a.target || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      if (!url.pathname.startsWith("/ops") || url.pathname.startsWith("/ops/files") || url.pathname.startsWith("/ops/export")) return;
      setBusy(true);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  useEffect(() => {
    if (!busy) return;
    const t = setTimeout(() => setBusy(false), 15000);
    return () => clearTimeout(t);
  }, [busy]);
  return <div className={`navbar-progress${busy ? " on" : ""}`} aria-hidden="true" />;
}

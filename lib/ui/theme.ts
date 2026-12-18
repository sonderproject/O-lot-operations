"use client";
import { useEffect, useState } from "react";

// One Light / Dark setting for the whole app, the map included (owner, 2026-12-17).
// Light by default; each phone remembers its choice. The <head> script in app/layout.tsx applies it
// before the page paints, so there's no flash.
export const THEME_KEY = "olot-theme";
export type Theme = "light" | "dark";

export function useTheme(): [Theme, () => void] {
  const [theme, set] = useState<Theme>("light");
  useEffect(() => {
    const read = () => set(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    read();
    window.addEventListener("olot-theme", read);
    return () => window.removeEventListener("olot-theme", read);
  }, []);
  const toggle = () => {
    const next: Theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch {}
    window.dispatchEvent(new Event("olot-theme"));
  };
  return [theme, toggle];
}

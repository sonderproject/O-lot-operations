"use client";
import { useEffect } from "react";

// Locks the app after 30 minutes without a tap or key press, also when a phone wakes up
// from sleep. The server checks the same rule on every request (middleware.ts).
export default function IdleLock({ minutes = 30 }: { minutes?: number }) {
  useEffect(() => {
    let last = Date.now();
    const bump = () => { last = Date.now(); };
    const check = () => { if (Date.now() - last > minutes * 60_000) window.location.href = "/ops/lock"; };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    document.addEventListener("visibilitychange", check);
    const t = window.setInterval(check, 30_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      document.removeEventListener("visibilitychange", check);
      window.clearInterval(t);
    };
  }, [minutes]);
  return null;
}

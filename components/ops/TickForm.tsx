"use client";
import { useEffect, useState } from "react";

/**
 * Task check box. Shows the new state the moment it's tapped and ignores more taps until the
 * server answers, so a slow phone connection or a double tap can't undo the check-off.
 */
export default function TickForm({ action, done, title, back, row, stamp }: {
  action: (fd: FormData) => void | Promise<void>; done: boolean; title: string; back: string; row: "m" | "t"; stamp: number;
}) {
  const [pending, setPending] = useState<boolean | null>(null);
  useEffect(() => setPending(null), [stamp, done]); // a fresh page from the server shows the saved state
  const shown = pending ?? done;
  return (
    <form action={action} onSubmit={(e) => { if (pending !== null) e.preventDefault(); else setPending(!done); }}>
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="row" value={row} />
      <input type="hidden" name="want" value={done ? "off" : "on"} />
      <button className={`tick${shown ? " on" : ""}`} aria-busy={pending !== null} aria-label={done ? `Mark "${title}" not done` : `Mark "${title}" done`}>{shown ? "✓" : ""}</button>
    </form>
  );
}

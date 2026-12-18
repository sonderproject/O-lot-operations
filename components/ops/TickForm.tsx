"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { tickTask } from "@/lib/ops/task-actions";
import { dequeue, enqueue, readQueue } from "@/lib/ops/offline-queue";

/**
 * Task check box. Shows the new state the moment it's tapped and ignores more taps until the
 * server answers, so a slow phone connection or a double tap can't undo the check-off.
 * With no signal the tick is kept on the phone and sent when the signal is back (OfflineSync).
 * Without JavaScript the form still posts to `action`.
 */
export default function TickForm({ action, taskId, day, done, title, back, row, stamp, auto = false }: {
  action: (fd: FormData) => void | Promise<void>; taskId: string; day: string; done: boolean; title: string; back: string; row: "m" | "t"; stamp: number;
  /** Auto-completed (its time passed): shown ticked; a tap records this person's own check-off. */
  auto?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<boolean | null>(null);
  const [queued, setQueued] = useState<boolean | null>(null);
  useEffect(() => setPending(null), [stamp, done]); // a fresh page from the server shows the saved state
  useEffect(() => {
    const q = readQueue().find((x) => x.k === "t" && x.id === taskId && x.day === day);
    setQueued(q && q.k === "t" ? q.want === "on" : null);
  }, [taskId, day, stamp]);
  const shown = pending ?? queued ?? (done || auto);
  const want = (queued ?? done) ? "off" : "on";
  return (
    <form action={action} onSubmit={(e) => {
      e.preventDefault();
      if (pending !== null) return;
      const next = auto && !done && queued === null ? true : want === "on";
      setPending(next);
      tickTask(taskId, day, want).then((res) => {
        dequeue([{ k: "t", id: taskId, day, want, at: Date.now() }]); setQueued(null);
        if (res.ok) { router.refresh(); return; }
        setPending(null);
        router.replace(`${back}${back.includes("?") ? "&" : "?"}err=${res.err ?? "save"}#${row}-${taskId}`, { scroll: false });
      }).catch(() => {
        enqueue([{ k: "t", id: taskId, day, want, at: Date.now() }]);
        setQueued(next); setPending(null);
      });
    }}>
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="row" value={row} />
      <input type="hidden" name="want" value={want} />
      <button className={`tick${shown ? " on" : ""}${queued !== null ? " queued" : ""}`} aria-busy={pending !== null} title={queued !== null ? "Saved on this phone. Sends when the signal is back." : undefined} aria-label={shown && !auto ? `Mark "${title}" not done` : auto && !done ? `"${title}" auto-completed. Tap to check it off yourself` : `Mark "${title}" done`}>{shown ? "✓" : ""}</button>
    </form>
  );
}

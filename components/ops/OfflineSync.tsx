"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CloudOff, RefreshCw } from "lucide-react";
import { dequeue, onQueueChange, readQueue, setQueueUser, type QItem } from "@/lib/ops/offline-queue";
import { setChecks } from "@/lib/ops/wellness-actions";
import { tickTask } from "@/lib/ops/task-actions";

/**
 * Sends what the phone saved while it had no signal (wellness taps, task ticks), as soon as the signal
 * is back: on reconnect, when the app comes back to the screen, and every 20 seconds while anything waits.
 * Shows a small bar so staff know their taps are safe and not lost.
 */
export default function OfflineSync({ userId }: { userId: string }) {
  const router = useRouter();
  const [n, setN] = useState(0);
  const [state, setState] = useState<"" | "sending" | "waiting">("");
  const [dropped, setDropped] = useState(0);
  const busy = useRef(false);
  setQueueUser(userId);

  const flush = useCallback(async () => {
    if (busy.current) return;
    const list = readQueue();
    if (!list.length) return;
    busy.current = true; setState("sending");
    let sent = 0, refused = 0, offline = false;
    // Wellness: one call per day + round.
    const w = list.filter((x): x is Extract<QItem, { k: "w" }> => x.k === "w");
    const groups = new Map<string, typeof w>();
    w.forEach((x) => groups.set(`${x.day}|${x.round}`, [...(groups.get(`${x.day}|${x.round}`) ?? []), x]));
    for (const [, g] of groups) {
      try {
        const res = await setChecks(g.map((x) => ({ pid: x.pid, status: x.status })), g[0].day, g[0].round);
        dequeue(g); if (res.ok) sent += g.length; else refused += g.length;
      } catch { offline = true; break; }
    }
    if (!offline) {
      for (const t of list.filter((x): x is Extract<QItem, { k: "t" }> => x.k === "t")) {
        try {
          const res = await tickTask(t.id, t.day, t.want);
          dequeue([t]); if (res.ok) sent++; else refused++;
        } catch { offline = true; break; }
      }
    }
    busy.current = false;
    if (refused) setDropped((d) => d + refused);
    setState(readQueue().length ? "waiting" : "");
    if (sent) router.refresh();
  }, [router]);

  useEffect(() => {
    const count = () => setN(readQueue().length);
    count();
    const off = onQueueChange(count);
    const go = () => { void flush(); };
    const vis = () => { if (document.visibilityState === "visible") go(); };
    window.addEventListener("online", go);
    document.addEventListener("visibilitychange", vis);
    const timer = setInterval(() => { if (readQueue().length) go(); }, 20000);
    go();
    return () => { off(); window.removeEventListener("online", go); document.removeEventListener("visibilitychange", vis); clearInterval(timer); };
  }, [flush]);

  if (!n && !dropped) return null;
  return (
    <div className="offbar no-print" role="status" aria-live="polite">
      {n > 0 ? (
        <>
          <CloudOff size={16} aria-hidden="true" />
          <span className="grow">{state === "sending" ? `Sending ${n} saved ${n === 1 ? "change" : "changes"}…` : `Weak signal: ${n} ${n === 1 ? "change is" : "changes are"} saved on this phone and will send when the signal is back.`}</span>
          <button type="button" className="btn small" onClick={() => void flush()} disabled={state === "sending"}><RefreshCw size={14} aria-hidden="true" /> Send now</button>
        </>
      ) : (
        <>
          <span className="grow">{dropped} saved {dropped === 1 ? "change" : "changes"} couldn&apos;t be added (the day had passed, the person left, or it wasn&apos;t yours to change). Please check and redo {dropped === 1 ? "it" : "them"}.</span>
          <button type="button" className="btn small" onClick={() => setDropped(0)}>OK</button>
        </>
      )}
    </div>
  );
}

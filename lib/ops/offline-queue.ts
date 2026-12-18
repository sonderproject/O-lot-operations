// Weak-signal queue (owner, 2026-12-18): wellness taps and task ticks that couldn't reach the server
// are kept on this phone and sent when the signal is back. Ids only (never names). One queue per
// person, so a tap is never sent under someone else's login on a shared work phone.

export type QItem =
  | { k: "w"; pid: string; day: string; round: string; status: string | null; at: number }
  | { k: "t"; id: string; day: string; want: "on" | "off"; at: number };

const EVENT = "olot-queue";
let uid = "";
const key = () => (uid ? `olot-q-${uid}` : "");

export function setQueueUser(id: string) { uid = id; }

export function readQueue(): QItem[] {
  if (typeof window === "undefined" || !key()) return [];
  try { const v = JSON.parse(localStorage.getItem(key()) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}

function write(list: QItem[]) {
  if (!key()) return;
  try {
    if (list.length) localStorage.setItem(key(), JSON.stringify(list)); else localStorage.removeItem(key());
  } catch { /* storage full or blocked: nothing more we can do on the phone */ }
  window.dispatchEvent(new Event(EVENT));
}

const same = (a: QItem, b: QItem) =>
  a.k === "w" && b.k === "w" ? a.pid === b.pid && a.day === b.day && a.round === b.round
    : a.k === "t" && b.k === "t" ? a.id === b.id && a.day === b.day : false;

/** Adds changes to the queue; a newer change for the same person/round or task replaces the older one. */
export function enqueue(items: QItem[]) {
  let list = readQueue();
  for (const it of items) list = [...list.filter((x) => !same(x, it)), it];
  write(list);
}

/** Takes sent (or refused) items off the queue, unless a newer change for the same thing came in meanwhile. */
export function dequeue(items: QItem[]) {
  write(readQueue().filter((x) => !items.some((y) => same(x, y) && y.at >= x.at)));
}

export function onQueueChange(fn: () => void) {
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", fn);
  return () => { window.removeEventListener(EVENT, fn); window.removeEventListener("storage", fn); };
}

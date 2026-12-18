"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, CircleAlert, CircleX } from "lucide-react";
import { setSupplyStatus } from "@/lib/ops/supply-actions";

type S = "good" | "low" | "out";
const OPTS: { k: S; label: string; cls: string; Icon: typeof Check }[] = [
  { k: "good", label: "Good", cls: "present", Icon: Check },
  { k: "low", label: "Low", cls: "locked", Icon: CircleAlert },
  { k: "out", label: "Out", cls: "not_present", Icon: CircleX },
];

/** Three big buttons per supply. Shows the new choice at once; goes back if it didn't save. */
export default function SupplyStatus({ id, name, status }: { id: string; name: string; status: S }) {
  const router = useRouter();
  const [s, setS] = useState<S>(status);
  const [err, setErr] = useState(false);
  const [busy, start] = useTransition();
  const pick = (k: S) => {
    if (k === s || busy) return;
    const before = s; setS(k); setErr(false);
    start(async () => {
      const res = await setSupplyStatus(id, k).catch(() => ({ ok: false }));
      if (!res.ok) { setS(before); setErr(true); return; }
      router.refresh();
    });
  };
  return (
    <div className="stack" style={{ gap: 4 }}>
      <div className="sstat" role="group" aria-label={`${name}: how much is left`}>
        {OPTS.map(({ k, label, cls, Icon }) => (
          <button key={k} type="button" className={`wbtn ${cls}${s === k ? " on" : ""}`} aria-pressed={s === k} aria-busy={busy} onClick={() => pick(k)}>
            <Icon size={16} aria-hidden="true" /> {label}
          </button>
        ))}
      </div>
      {err && <span className="err" role="alert" style={{ fontSize: ".85rem" }}>Didn&apos;t save. Check your signal and tap again.</span>}
    </div>
  );
}

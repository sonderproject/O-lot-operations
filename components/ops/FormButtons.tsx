"use client";
import { useRef, useState } from "react";
import { Printer, Share2 } from "lucide-react";

/** Print and Send for a blank form. Send hands the file to the phone's share menu (Teams, email, text). */
export function FormButtons({ id, name, mime }: { id: string; name: string; mime: string }) {
  const file = useRef<File | null>(null);
  const [msg, setMsg] = useState("");

  async function send() {
    setMsg("");
    try {
      if (!file.current) {
        const r = await fetch(`/ops/files/${id}?for=send`, { cache: "no-store" });
        if (!r.ok) throw new Error("fetch");
        file.current = new File([await r.blob()], name, { type: mime });
      }
      const data = { files: [file.current], title: name };
      if (!navigator.canShare?.(data)) { setMsg("This phone can't send files from here. Use Print, then share from there."); return; }
      await navigator.share(data);
    } catch (e) {
      const n = (e as Error)?.name;
      if (n === "AbortError") return; // closed the share menu
      setMsg(n === "NotAllowedError" ? "Ready. Tap Send again." : "Couldn't send. Try again.");
    }
  }

  return (
    <>
      <a className="btn small" href={`/ops/files/${id}?for=print`} target="_blank" rel="noopener" aria-label={`Print ${name}`}><Printer size={14} /> Print</a>
      <button type="button" className="btn small" onClick={send} aria-label={`Send ${name}`}><Share2 size={14} /> Send</button>
      {msg && <span className="muted" role="status" style={{ fontSize: ".82rem", flexBasis: "100%" }}>{msg}</span>}
    </>
  );
}

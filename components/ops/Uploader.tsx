"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { finishUpload, startUpload, type Category } from "@/lib/ops/files-actions";

/** Pick a file (PDF, Word or photo, up to 10 MB); it goes straight to private storage. */
export default function Uploader({ kind, pid = null, label = "Upload a file", replaceId = null, category = "form" }: { kind: "template" | "client"; pid?: string | null; label?: string; replaceId?: string | null; category?: Category }) {
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const pick = async () => {
    const file = input.current?.files?.[0];
    if (!file) return;
    setBusy(true); setMsg("Uploading…");
    try {
      const s = await startUpload(kind, pid, file.size, file.type, category);
      if (!s.ok || !s.url || !s.path) { setMsg(s.msg ?? "Upload failed."); return; }
      const body = new FormData();
      body.append("cacheControl", "3600");
      body.append("", file);
      const res = await fetch(s.url, { method: "PUT", body, headers: { "x-upsert": "false", apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "" } });
      if (!res.ok) { setMsg("Upload failed. Check your signal and try again."); return; }
      const f = await finishUpload(kind, pid, s.path, file.name, file.size, file.type, replaceId, category);
      setMsg(f.ok ? (replaceId ? "Replaced." : "Uploaded.") : f.msg ?? "Upload failed.");
      if (f.ok) router.refresh();
    } catch {
      setMsg("Upload failed. Check your signal and try again.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="row">
      <label className="btn small" style={{ display: "inline-flex", flexDirection: "row" }}>
        {busy ? "Uploading…" : label}
        <input ref={input} type="file" accept=".pdf,.doc,.docx,image/*" onChange={pick} disabled={busy} hidden />
      </label>
      {msg && <span className="muted" role="status">{msg}</span>}
    </div>
  );
}

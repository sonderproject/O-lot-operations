"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, CheckCircle2, AlertTriangle } from "lucide-react";
import { saveRound, startRoundPhoto } from "@/lib/ops/rounds-actions";

/** Log one site round: site, All clear / Something to report, a short note, an optional photo. */
export default function RoundForm({ sites, defaultSite }: { sites: { code: string; name: string }[]; defaultSite: string }) {
  const router = useRouter();
  const [site, setSite] = useState(defaultSite);
  const [status, setStatus] = useState<"clear" | "issue" | "">("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const submit = async () => {
    if (busy) return;
    if (!status) { setMsg({ ok: false, text: "Pick All clear or Something to report." }); return; }
    setBusy(true); setMsg(null);
    try {
      let path: string | null = null;
      if (file) {
        const s = await startRoundPhoto(file.size, file.type || "image/jpeg");
        if (!s.ok || !s.url || !s.path) { setMsg({ ok: false, text: s.msg ?? "Photo upload failed." }); setBusy(false); return; }
        const body = new FormData(); body.append("cacheControl", "3600"); body.append("", file);
        const up = await fetch(s.url, { method: "PUT", body, headers: { "x-upsert": "false", apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "" } });
        if (!up.ok) { setMsg({ ok: false, text: "Photo upload failed. Try again." }); setBusy(false); return; }
        path = s.path;
      }
      const res = await saveRound(site, status, note, path);
      if (!res.ok) { setMsg({ ok: false, text: res.msg ?? "Couldn't save." }); setBusy(false); return; }
      setStatus(""); setNote(""); setFile(null); if (input.current) input.current.value = "";
      setMsg({ ok: true, text: "Round saved." }); setBusy(false);
      router.refresh();
    } catch {
      setMsg({ ok: false, text: "No signal. Nothing was saved yet. Try again when you have signal." }); setBusy(false);
    }
  };

  return (
    <div className="stack" style={{ gap: 12 }}>
      {sites.length > 1 && (
        <div className="row" style={{ gap: 8 }} role="group" aria-label="Site">
          {sites.map((s) => <button key={s.code} type="button" className={`btn${site === s.code ? " on primary" : ""}`} aria-pressed={site === s.code} onClick={() => setSite(s.code)}>{s.name}</button>)}
        </div>
      )}
      <div className="rchoice">
        <button type="button" className={`wbtn present${status === "clear" ? " on" : ""}`} aria-pressed={status === "clear"} onClick={() => setStatus("clear")}><CheckCircle2 size={18} aria-hidden="true" /> All clear</button>
        <button type="button" className={`wbtn not_present${status === "issue" ? " on" : ""}`} aria-pressed={status === "issue"} onClick={() => setStatus("issue")}><AlertTriangle size={18} aria-hidden="true" /> Something to report</button>
      </div>
      <label className="stack" style={{ gap: 4 }}>
        <b style={{ fontSize: ".9rem" }}>{status === "issue" ? "What did you find?" : "Note (optional)"}</b>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} placeholder="Site condition only, e.g. gate open, light out, trash by row C" />
      </label>
      <label className="btn" style={{ justifyContent: "center" }}>
        <Camera size={16} aria-hidden="true" /> {file ? "Change photo" : "Take a photo"}
        <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      {file && <p className="muted" style={{ margin: 0 }}>Photo ready: {Math.max(1, Math.round(file.size / 1024))} KB</p>}
      <button type="button" className="btn primary" onClick={submit} disabled={busy}>{busy ? "Saving…" : "Save round"}</button>
      {msg && <div className={msg.ok ? "flag" : "err"} role="status">{msg.text}</div>}
    </div>
  );
}

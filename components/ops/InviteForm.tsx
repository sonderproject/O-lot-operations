"use client";
import { useState } from "react";
import { createInvite } from "@/lib/ops/admin-actions";

const link = (email: string, token: string) => `${window.location.origin}/join?email=${encodeURIComponent(email)}&t=${token}`;
const mailto = (email: string, token: string, name: string) => {
  const body = `Hi${name ? ` ${name.split(" ")[0]}` : ""},\n\nHere's your link to set up your O-lot Ops account. Open it on the work phone, enter your name and pick a password (10+ characters):\n\n${link(email, token)}\n\nThe link is just for you, please don't forward it.\n`;
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent("Your O-lot Ops account")}&body=${encodeURIComponent(body)}`;
};

/** Invite button on a staff member: type their email, then the Admin's own email app opens with their personal link. */
export function InviteForm({ staffId, name }: { staffId: string | null; name: string }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState<{ email: string; token: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!open) return <button type="button" className="btn small primary" onClick={() => setOpen(true)}>Invite</button>;
  return (
    <form className="stack invite" style={{ flexBasis: "100%" }} onSubmit={async (e) => {
      e.preventDefault();
      if (busy) return;
      const fd = new FormData(e.currentTarget);
      setBusy(true); setMsg(null);
      const r = await createInvite(staffId, String(fd.get("email")), String(fd.get("role")));
      setBusy(false);
      if (!r.ok || !r.token || !r.email) { setMsg(r.msg ?? "Couldn't save the invite."); return; }
      setDone({ email: r.email, token: r.token });
      window.location.href = mailto(r.email, r.token, name);
    }}>
      {done ? <InviteLinks email={done.email} token={done.token} name={name} note="Your email app should be open with the link. If not:" /> : <>
        <div className="grid2">
          <label>{name ? `${name}'s email` : "Email"}<input className="input" name="email" type="email" required autoComplete="off" /></label>
          <label>Role<select className="input" name="role" defaultValue="staff"><option value="staff">Staff</option><option value="lead">Lead</option><option value="admin">Admin</option></select></label>
        </div>
        <div className="row"><button className="btn primary small" disabled={busy}>{busy ? "Saving…" : "Send invite link"}</button>
          <button type="button" className="btn small" onClick={() => setOpen(false)}>Cancel</button>{msg && <span className="err" role="alert">{msg}</span>}</div>
      </>}
    </form>
  );
}

/** "Email" (opens the Admin's email app) and "Copy link" (for Teams or a text) for a waiting invite. */
export function InviteLinks({ email, token, name = "", note }: { email: string; token: string; name?: string; note?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="row">
      {note && <span className="muted" style={{ fontSize: ".85rem" }}>{note}</span>}
      <a className="btn small" href="#" onClick={(e) => { e.preventDefault(); window.location.href = mailto(email, token, name); }}>Email link</a>
      <button type="button" className="btn small" onClick={async () => {
        try { await navigator.clipboard.writeText(link(email, token)); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { window.prompt("Copy this link", link(email, token)); }
      }}>{copied ? "Copied" : "Copy link"}</button>
    </div>
  );
}

import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/server";
import { msReady, redirectUri } from "@/lib/ops/ms-graph";
import { disconnect, sendNow, setFile } from "@/lib/ops/ms-actions";

// Admin → Excel link (owner, 2026-12-18): connect a Microsoft account, pick the workbook by its
// sharing link, see what was sent. Changes go out every 2 minutes on their own; "Send now" too.

const MSG: Record<string, string> = {
  "ok=connected": "Microsoft connected. Now paste the workbook's link.", "ok=file": "Workbook linked. New changes go to it within 2 minutes.",
  "ok=sent": "Sent.", "ok=disconnected": "Microsoft disconnected. Nothing more is sent until you connect again.",
  "err=setup": "Not set up yet: the Microsoft keys and the server key need adding in Vercel (steps below).",
  "err=state": "That sign-in link expired. Tap Connect Microsoft again.", "err=denied": "Sign-in was cancelled.",
  "err=consent": "Microsoft didn't allow the app. Your org may need IT to approve it.", "err=signin": "Microsoft sign-in failed. Connect Microsoft again.",
  "err=save": "Couldn't save. Try again.", "err=link": "That doesn't look like a SharePoint or OneDrive link.",
  "err=notconnected": "Connect Microsoft first.", "err=nofile": "Couldn't open that file with your account. Check the link and that you can edit it.",
  "err=notxlsx": "That link isn't an Excel workbook (.xlsx).", "err=busy": "A send is already running. Check again in a minute.",
  "err=send": "Not everything was sent. See the last run below.",
};
const at = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "never");

export default async function ExcelLink({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const msg = sp.err ? MSG[`err=${sp.err}`] : sp.ok ? MSG[`ok=${sp.ok}`] : null;
  const ready = msReady();
  let link: { account: string | null; refresh_enc: string | null; file_name: string | null; web_url: string | null; last_run_at: string | null; last_ok_at: string | null; last_error: string | null; last_report: { added?: number; updated?: number; same?: number; notes?: string[]; at?: string } } | null = null;
  let waiting = 0, other = 0;
  if (ready) {
    const db = adminClient();
    const [{ data }, { count: w }, { count: o }] = await Promise.all([
      db.from("ms_link").select("account,refresh_enc,file_name,web_url,last_run_at,last_ok_at,last_error,last_report").eq("id", 1).maybeSingle(),
      db.from("sync_outbox").select("id", { count: "exact", head: true }).is("sent_at", null).eq("tbl", "records"),
      db.from("sync_outbox").select("id", { count: "exact", head: true }).is("sent_at", null).neq("tbl", "records"),
    ]);
    link = data;
    waiting = w ?? 0; other = o ?? 0;
  }
  const connected = Boolean(link?.refresh_enc);
  const rep = link?.last_report ?? {};

  return (
    <>
      <div><div className="eyebrow"><Link href="/ops/admin">Admin</Link></div><h1 className="page-title">Excel link</h1>
        <p className="muted" style={{ margin: 0 }}>Tracker entries made or changed in the app are written into the workbook&apos;s own sheets and columns. Layout, wording and formulas are never changed.</p></div>
      {msg && <div className={sp.err ? "err" : "flag"}>{msg}</div>}

      {!ready && (
        <section className="card stack">
          <h2 className="section-title">Set up (once)</h2>
          <ol className="stack" style={{ margin: 0, paddingLeft: 18 }}>
            <li>Register the app with Microsoft and copy its Application (client) ID and a client secret.</li>
            <li>Redirect URI to enter there: <code style={{ wordBreak: "break-all" }}>{redirectUri()}</code></li>
            <li>In Vercel add <code>MS_CLIENT_ID</code>, <code>MS_CLIENT_SECRET</code> and <code>SUPABASE_SERVICE_ROLE_KEY</code>, then redeploy.</li>
          </ol>
        </section>
      )}

      {ready && (
        <>
          <section className="card stack">
            <h2 className="section-title">1. Microsoft account</h2>
            {connected ? <p style={{ margin: 0 }}>Connected as <b>{link?.account}</b>. The app edits the workbook with this account&apos;s access.</p>
              : <p className="muted" style={{ margin: 0 }}>Not connected. Sign in with the work account that can edit the workbook.</p>}
            <div className="row">
              <a className={`btn ${connected ? "" : "primary"}`} href="/api/ms/connect">{connected ? "Connect a different account" : "Connect Microsoft"}</a>
              {connected && <form action={disconnect}><button className="btn">Disconnect</button></form>}
            </div>
          </section>

          <section className="card stack">
            <h2 className="section-title">2. Workbook</h2>
            {link?.file_name ? <p style={{ margin: 0 }}>Linked: <b>{link.file_name}</b>{link.web_url && <> · <a href={link.web_url} target="_blank" rel="noreferrer">Open in Excel</a></>}</p>
              : <p className="muted" style={{ margin: 0 }}>No workbook yet. Test on a copy first.</p>}
            <form action={setFile} className="stack">
              <label className="stack" style={{ gap: 4 }}><span>Sharing link (SharePoint or OneDrive)</span>
                <input className="input" name="url" type="url" required placeholder="https://…sharepoint.com/…" disabled={!connected} /></label>
              <span className="muted">The workbook must be in the connected account&apos;s own OneDrive.</span>
              <button className="btn primary" disabled={!connected}>{link?.file_name ? "Use this workbook instead" : "Link workbook"}</button>
            </form>
          </section>

          <section className="card stack">
            <h2 className="section-title">3. Sending</h2>
            <p style={{ margin: 0 }}><b>{waiting}</b> tracker {waiting === 1 ? "change" : "changes"} waiting. Sent on their own every 2 minutes.</p>
            <p className="muted" style={{ margin: 0 }}>Last run {at(link?.last_run_at)} · last success {at(link?.last_ok_at)}{rep.at ? ` · ${rep.added ?? 0} added, ${rep.updated ?? 0} updated, ${rep.same ?? 0} already matching` : ""}</p>
            {link?.last_error && <div className="err">{link.last_error}</div>}
            {(rep.notes ?? []).length > 0 && <ul style={{ margin: 0, paddingLeft: 18 }}>{rep.notes!.slice(0, 20).map((n, i) => <li key={i}>{n}</li>)}</ul>}
            <form action={sendNow}><button className="btn primary" disabled={!connected || !link?.file_name}>Send now</button></form>
            {other > 0 && <p className="muted" style={{ margin: 0 }}>{other} roster and supplies changes stay saved for later: their sheets aren&apos;t linked yet.</p>}
          </section>
        </>
      )}
    </>
  );
}

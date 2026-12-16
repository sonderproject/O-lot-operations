import { verifyCode } from "@/lib/ops/mfa";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

async function finishSetup(fd: FormData) {
  "use server";
  await requireUser({ allowPendingCode: true });
  const sb = await supabase();
  const factorId = String(fd.get("factor") ?? "");
  const code = String(fd.get("code") ?? "").replace(/\D/g, "");
  const { error } = await verifyCode(sb, factorId, code);
  if (error) redirect("/ops/security?enroll=1&err=code");
  // Clear any other half-finished setups now that one worked.
  const { data: f } = await sb.auth.mfa.listFactors();
  for (const x of f?.all ?? []) if (x.status !== "verified") await sb.auth.mfa.unenroll({ factorId: x.id });
  redirect("/ops/security?done=1");
}

async function signOutEverywhere() {
  "use server";
  await requireUser({ allowPendingCode: true });
  await (await supabase()).auth.signOut({ scope: "global" });
  redirect("/login?reason=everywhere");
}

export default async function Security({ searchParams }: { searchParams: Promise<{ setup?: string; enroll?: string; err?: string; done?: string }> }) {
  const me = await requireUser({ allowPendingCode: true });
  const sp = await searchParams;
  const sb = await supabase();
  const { data: f } = await sb.auth.mfa.listFactors();
  const verified = (f?.totp ?? []).length > 0;
  // The QR code only comes back from enroll(), so each visit to the setup step starts a fresh one.
  // Only stale half-finished setups (10+ min) are cleared here: a repeat render must never remove
  // the setup whose QR is on screen.
  let qr: { svg: string; secret: string; id: string } | null = null;
  if (sp.enroll && !verified) {
    const stale = Date.now() - 10 * 60_000;
    for (const x of f?.all ?? []) if (x.status !== "verified" && Date.parse(x.created_at) < stale) await sb.auth.mfa.unenroll({ factorId: x.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `O-lot Ops ${Date.now()}`, issuer: "O-lot Ops" });
    if (error) console.error("sign-in code enroll failed:", error.message);
    if (data) qr = { svg: data.totp.qr_code, secret: data.totp.secret, id: data.id };
  }

  return (
    <>
      <div><div className="eyebrow">Your account · {me.email}</div><h1 className="page-title">Sign-in security</h1></div>
      {sp.done && <div className="flag">Sign-in code is on. You&apos;ll enter a code each time you sign in.</div>}
      {sp.err === "code" && <div className="err">That code didn&apos;t match. Scan again and use the newest code.</div>}
      {me.role === "admin" && !verified && !qr && (
        <div className="flag">Admin accounts hold the whole roster, so they need a sign-in code. Set it up to continue.</div>
      )}

      <section className="card">
        <h2 className="section-title">Sign-in code</h2>
        {verified ? <p>On. Codes come from your authenticator app.</p> : qr ? (
          <form action={finishSetup} className="stack">
            <p>1. Open an authenticator app (Google Authenticator, Microsoft Authenticator or 1Password) and scan this code.</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr.svg} alt="Sign-in code QR" width={200} height={200} style={{ background: "#fff", borderRadius: 12, padding: 8 }} />
            <details><summary>Can&apos;t scan? Type this key instead</summary><code style={{ wordBreak: "break-all" }}>{qr.secret}</code></details>
            <input type="hidden" name="factor" value={qr.id} />
            <label>2. Enter the 6-digit code it shows<input className="input" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required /></label>
            <button className="btn primary">Turn on</button>
          </form>
        ) : (
          <div className="stack"><p className="muted" style={{ margin: 0 }}>Adds a 6-digit code from your phone to every sign-in.</p>
            {sp.enroll && <div className="err">Couldn&apos;t start setup. Try again.</div>}
            <Link prefetch={false} className="btn primary" style={{ alignSelf: "flex-start" }} href="/ops/security?enroll=1">Set up sign-in code</Link></div>
        )}
      </section>

      <section className="card">
        <h2 className="section-title">Sign out everywhere</h2>
        <p className="muted">Ends every sign-in to your account, on every phone and computer.</p>
        <form action={signOutEverywhere}><button className="btn danger">Sign out everywhere</button></form>
      </section>
    </>
  );
}

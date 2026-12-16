import { verifyCode } from "@/lib/ops/mfa";
import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase/server";

async function verify(fd: FormData) {
  "use server";
  const sb = await supabase();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data: f } = await sb.auth.mfa.listFactors();
  const factor = f?.totp?.[0];
  if (!factor) redirect("/ops/security?setup=1");
  const code = String(fd.get("code") ?? "").replace(/\D/g, "");
  const { error } = await verifyCode(sb, factor.id, code);
  if (error) redirect("/login/code?bad=1");
  redirect("/ops");
}

export default async function Code({ searchParams }: { searchParams: Promise<{ bad?: string }> }) {
  const { bad } = await searchParams;
  return (
    <main className="shell" style={{ maxWidth: 420 }}>
      <div><div className="eyebrow">Admin sign-in</div><h1 className="page-title">Enter your sign-in code</h1></div>
      {bad && <div className="err">That code didn&apos;t work. Use the newest 6-digit code from your authenticator app.</div>}
      <form action={verify} className="card">
        <label>6-digit code<input className="input" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus /></label>
        <button className="btn primary">Continue</button>
      </form>
      <p className="muted">Open your authenticator app and find O-lot Ops.</p>
    </main>
  );
}

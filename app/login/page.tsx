import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase/server";
import { SEEN_COOKIE, START_COOKIE } from "@/lib/ops/session";

async function signIn(fd: FormData) {
  "use server";
  const sb = await supabase();
  const { error } = await sb.auth.signInWithPassword({ email: String(fd.get("email")).trim(), password: String(fd.get("password")) });
  if (error) redirect("/login?reason=bad");
  await sb.rpc("note_seen", { p_login: true }); // marks where "Since your last shift" starts
  const now = String(Date.now());
  const store = await cookies();
  const opts = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };
  store.set(START_COOKIE, now, opts);
  store.set(SEEN_COOKIE, now, opts);
  redirect("/ops");
}

const MESSAGES: Record<string, { cls: string; text: string }> = {
  bad: { cls: "err", text: "Wrong email or password." },
  noaccess: { cls: "err", text: "This account has no access. Ask your program manager for an invite." },
  locked: { cls: "flag", text: "Locked after 30 minutes without use. Sign in again." },
  shift: { cls: "flag", text: "Your shift sign-in ended. Sign in again to keep going." },
  out: { cls: "flag", text: "Signed out." },
  everywhere: { cls: "flag", text: "Signed out on every device." },
  joined: { cls: "flag", text: "Account created. Sign in with your email and password." },
  remote: { cls: "flag", text: "An Admin signed this account out. Sign in again." },
};

export default async function Login({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  const { reason } = await searchParams;
  const m = reason ? MESSAGES[reason] : undefined;
  return (
    <main className="shell" style={{ maxWidth: 420 }}>
      <div><div className="eyebrow">O-lot Ops</div><h1 className="page-title">Sign in</h1></div>
      {m && <div className={m.cls}>{m.text}</div>}
      <form action={signIn} className="card">
        <label>Email<input className="input" name="email" type="email" autoComplete="email" required /></label>
        <label>Password<input className="input" name="password" type="password" autoComplete="current-password" required /></label>
        <button className="btn primary">Sign in</button>
      </form>
      <p className="muted">Access is by invite only. Invited? <a href="/join">Create your account</a>.</p>
    </main>
  );
}

import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase/server";

async function signIn(fd: FormData) {
  "use server";
  const sb = await supabase();
  const { error } = await sb.auth.signInWithPassword({ email: String(fd.get("email")).trim(), password: String(fd.get("password")) });
  if (error) redirect("/login?reason=bad");
  redirect("/admin");
}

export default async function Login({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  const { reason } = await searchParams;
  return (
    <main className="shell" style={{ maxWidth: 420 }}>
      <div><div className="eyebrow">O-lot Ops</div><h1 className="page-title">Sign in</h1></div>
      {reason === "bad" && <div className="err">Wrong email or password.</div>}
      {reason === "noaccess" && <div className="err">This account has no access. Ask an admin for an invite.</div>}
      <form action={signIn} className="card">
        <label>Email<input className="input" name="email" type="email" autoComplete="email" required /></label>
        <label>Password<input className="input" name="password" type="password" autoComplete="current-password" required /></label>
        <button className="btn primary">Sign in</button>
      </form>
      <p className="muted">Access is by invite only.</p>
    </main>
  );
}

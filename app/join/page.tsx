import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase/server";

// Create an account for an invited email. Accounts without an invite get no access:
// the database only makes a profile when the email has a pending invite.
async function join(fd: FormData) {
  "use server";
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const full_name = String(fd.get("name") ?? "").trim();
  if (password.length < 10) redirect("/join?err=short");
  const sb = await supabase();
  const { error } = await sb.auth.signUp({ email, password, options: { data: { full_name }, emailRedirectTo: `${process.env.APP_URL ?? ""}/auth/callback` } });
  if (error) redirect("/join?err=fail");
  redirect("/join?sent=1");
}

export default async function Join({ searchParams }: { searchParams: Promise<{ err?: string; sent?: string }> }) {
  const { err, sent } = await searchParams;
  return (
    <main className="shell" style={{ maxWidth: 420 }}>
      <div><div className="eyebrow">O-lot Ops</div><h1 className="page-title">Create your account</h1></div>
      {sent ? <div className="flag">Check your email for a confirmation link, then sign in.</div> : <>
        {err === "short" && <div className="err">Use at least 10 characters for your password.</div>}
        {err === "fail" && <div className="err">Couldn&apos;t create the account. Try again, or ask your program manager.</div>}
        <form action={join} className="card">
          <label>Your name<input className="input" name="name" autoComplete="name" required /></label>
          <label>Work email (the one you were invited with)<input className="input" name="email" type="email" autoComplete="email" required /></label>
          <label>Password<input className="input" name="password" type="password" autoComplete="new-password" minLength={10} required /></label>
          <button className="btn primary">Create account</button>
        </form>
      </>}
      <p className="muted"><a href="/login">Back to sign in</a></p>
    </main>
  );
}

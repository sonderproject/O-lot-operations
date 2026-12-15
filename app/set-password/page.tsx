import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase/server";

async function save(fd: FormData) {
  "use server";
  const sb = await supabase();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const pw = String(fd.get("password"));
  if (pw.length < 10) redirect("/set-password?short=1");
  const { error } = await sb.auth.updateUser({ password: pw, data: { full_name: String(fd.get("name") ?? "").trim() } });
  if (error) redirect("/set-password?short=1");
  const name = String(fd.get("name") ?? "").trim();
  if (name) await sb.from("profiles").update({ full_name: name }).eq("id", user.id);
  redirect("/admin");
}

export default async function SetPassword({ searchParams }: { searchParams: Promise<{ short?: string }> }) {
  const { short } = await searchParams;
  return (
    <main className="shell" style={{ maxWidth: 420 }}>
      <div><div className="eyebrow">Welcome</div><h1 className="page-title">Set your password</h1></div>
      {short && <div className="err">Use at least 10 characters.</div>}
      <form action={save} className="card">
        <label>Your name<input className="input" name="name" autoComplete="name" /></label>
        <label>New password<input className="input" name="password" type="password" autoComplete="new-password" minLength={10} required /></label>
        <button className="btn primary">Save and continue</button>
      </form>
    </main>
  );
}

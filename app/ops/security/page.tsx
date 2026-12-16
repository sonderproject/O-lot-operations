import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

async function signOutEverywhere() {
  "use server";
  await requireUser();
  await (await supabase()).auth.signOut({ scope: "global" });
  redirect("/login?reason=everywhere");
}

export default async function Security() {
  const me = await requireUser();
  return (
    <>
      <div><div className="eyebrow">Your account · {me.email}</div><h1 className="page-title">Sign out everywhere</h1></div>
      <section className="card">
        <p className="muted">Ends every sign-in to your account, on every phone and computer. Use it if a phone goes missing.</p>
        <form action={signOutEverywhere}><button className="btn danger">Sign out everywhere</button></form>
      </section>
    </>
  );
}

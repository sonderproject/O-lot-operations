import Nav from "@/components/Nav";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

async function signOut() {
  "use server";
  const sb = await supabase();
  await sb.auth.signOut();
  redirect("/login");
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireUser();
  const sb = await supabase();
  const [{ data: notices }, { data: reads }, { count: queue }] = await Promise.all([
    sb.from("notices").select("id"),
    sb.from("notice_reads").select("notice_id").eq("user_id", me.id),
    me.role === "admin"
      ? sb.from("form_submissions").select("id", { count: "exact", head: true }).eq("status", "new")
      : Promise.resolve({ count: 0 }),
  ]);
  const seen = new Set((reads ?? []).map((r) => r.notice_id));
  const unread = (notices ?? []).filter((n) => !seen.has(n.id)).length;
  return (
    <>
      <header className="top">
        <div className="top-in">
          <span className="brand">O-lot Ops</span>
          <Nav admin={me.role === "admin"} unread={unread} queue={queue ?? 0} />
          <span className="grow" />
          <form action={signOut}><button className="btn small">Sign out</button></form>
        </div>
      </header>
      <main className="shell">{children}</main>
    </>
  );
}

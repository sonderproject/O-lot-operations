import Link from "next/link";
import { redirect } from "next/navigation";
import AppNav, { AreaBar } from "@/components/ops/AppNav";
import IdleLock from "@/components/ops/IdleLock";
import NavProgress from "@/components/ops/NavProgress";
import OfflineSync from "@/components/ops/OfflineSync";
import ThemeToggle from "@/components/ops/ThemeToggle";
import { Suspense } from "react";
import { canHandoff, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { pendingHandoffs } from "@/lib/ops/handoffs";
import { IDLE_MINUTES } from "@/lib/ops/session";

export const dynamic = "force-dynamic";

async function signOut() {
  "use server";
  await (await supabase()).auth.signOut();
  redirect("/login?reason=out");
}

export default async function OpsLayout({ children }: { children: React.ReactNode }) {
  const me = await requireUser();
  const handoffsOn = canHandoff(me);
  const sb = await supabase();
  const [pending, alerts] = handoffsOn
    ? await Promise.all([pendingHandoffs(sb, me.id), sb.from("supplies").select("id", { count: "exact", head: true }).eq("active", true).neq("status", "good").is("ordered_at", null).then((r) => r.count ?? 0)])
    : [[], 0];
  return (
    <>
      <Suspense fallback={null}><NavProgress /></Suspense>
      <header className="top"><div className="top-in">
        <Link href="/ops" className="brand"><span className="brand-mark" aria-hidden="true">O</span>O-lot Ops</Link>
        <span className="grow" />
        <ThemeToggle />
        <AppNav who={{ admin: me.role === "admin", lead: me.role === "lead", position: me.position }} pending={pending.length} alerts={alerts} signOut={signOut} />
        <form action={signOut} className="desk-only"><button className="btn small">Sign out</button></form>
      </div></header>
      <AreaBar />
      <OfflineSync userId={me.id} />
      <main className="shell">{children}</main>
      <IdleLock minutes={IDLE_MINUTES} />
    </>
  );
}

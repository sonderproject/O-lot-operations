import Link from "next/link";
import { redirect } from "next/navigation";
import OpsNav from "@/components/ops/OpsNav";
import IdleLock from "@/components/ops/IdleLock";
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
  const pending = handoffsOn ? await pendingHandoffs(await supabase(), me.id) : [];
  return (
    <>
      <header className="top"><div className="top-in">
        <Link href="/ops" className="brand">O-lot Ops</Link>
        <OpsNav admin={me.role === "admin"} handoffs={handoffsOn} pending={pending.length} />
        <span className="grow" />
        <form action={signOut}><button className="btn small">Sign out</button></form>
      </div></header>
      <main className="shell">{children}</main>
      <IdleLock minutes={IDLE_MINUTES} />
    </>
  );
}

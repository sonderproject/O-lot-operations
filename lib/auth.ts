import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase/server";

export type Me = { id: string; email: string; full_name: string; role: "admin" | "staff" };

/** The only place the signed-in user comes from. Sends everyone else to /login. */
export async function requireUser(): Promise<Me> {
  const sb = await supabase();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data: p } = await sb.from("profiles").select("id,email,full_name,role,active").eq("id", user.id).maybeSingle();
  if (!p || !p.active) redirect("/login?reason=noaccess");
  return { id: p.id, email: p.email, full_name: p.full_name, role: p.role };
}

export async function requireAdmin(): Promise<Me> {
  const me = await requireUser();
  if (me.role !== "admin") redirect("/");
  return me;
}

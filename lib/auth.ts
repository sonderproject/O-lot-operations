import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase/server";

export type Role = "admin" | "lead" | "staff";
export type Me = { id: string; email: string; full_name: string; role: Role; staffId: string | null };

export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", lead: "Lead", staff: "Staff" };

/** The only place the signed-in user comes from. Sends everyone else to /login. */
export async function requireUser(): Promise<Me> {
  const sb = await supabase();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data: p } = await sb.from("profiles").select("id,email,full_name,role,active").eq("id", user.id).maybeSingle();
  if (!p || !p.active) redirect("/login?reason=noaccess");
  const { data: s } = await sb.from("staff").select("id").eq("profile_id", user.id).maybeSingle();
  return { id: p.id, email: p.email, full_name: p.full_name, role: p.role as Role, staffId: s?.id ?? null };
}

/** Handoffs are for Lead and Admin accounts only (owner's decision, 2026-12-16). */
export const canHandoff = (me: Me) => me.role === "admin" || me.role === "lead";

export async function requireLead(): Promise<Me> {
  const me = await requireUser();
  if (!canHandoff(me)) redirect("/ops?denied=1");
  return me;
}

export async function requireAdmin(): Promise<Me> {
  const me = await requireUser();
  if (me.role !== "admin") redirect("/ops?denied=1");
  return me;
}

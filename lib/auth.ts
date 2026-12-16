import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase/server";

export type Role = "admin" | "lead" | "staff";
export type Me = { id: string; email: string; full_name: string; role: Role; staffId: string | null };

export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", lead: "Lead", staff: "Staff" };

/**
 * The only place the signed-in user comes from. Sends everyone else to /login.
 * Admins must have passed their sign-in code (aal2); `allowPendingCode` is only for the
 * pages that set the code up.
 */
export async function requireUser(opts: { allowPendingCode?: boolean } = {}): Promise<Me> {
  const sb = await supabase();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data: p } = await sb.from("profiles").select("id,email,full_name,role,active").eq("id", user.id).maybeSingle();
  if (!p || !p.active) redirect("/login?reason=noaccess");
  if (p.role === "admin" && !opts.allowPendingCode) {
    const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel !== "aal2") redirect(aal?.nextLevel === "aal2" ? "/login/code" : "/ops/security?setup=1");
  }
  const { data: s } = await sb.from("staff").select("id").eq("profile_id", user.id).maybeSingle();
  return { id: p.id, email: p.email, full_name: p.full_name, role: p.role as Role, staffId: s?.id ?? null };
}

export async function requireLead(): Promise<Me> {
  const me = await requireUser();
  if (me.role === "staff") redirect("/ops?denied=1");
  return me;
}

export async function requireAdmin(): Promise<Me> {
  const me = await requireUser();
  if (me.role !== "admin") redirect("/ops?denied=1");
  return me;
}

export const isLead = (me: Me) => me.role === "admin" || me.role === "lead";

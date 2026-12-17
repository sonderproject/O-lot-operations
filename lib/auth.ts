import { cache } from "react";
import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase/server";

export type Role = "admin" | "lead" | "staff";
export type Me = { id: string; email: string; full_name: string; role: Role; staffId: string | null; position: "shelter_staff" | "case_manager" | null; staffName: string | null };

export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", lead: "Lead", staff: "Staff" };

/**
 * The only place the signed-in user comes from. Sends everyone else to /login.
 * Speed (2026-12-17): the sign-in token is checked locally against the project's signing key
 * (getClaims, ES256) instead of a trip to the auth server, and runs once per page view (cache).
 * A deactivated person is still cut off at once: the profile must be active here, and every
 * table's row-level security checks the same (app_private.is_member).
 */
export const requireUser = cache(async (): Promise<Me> => {
  const sb = await supabase();
  const { data } = await sb.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) redirect("/login");
  const [{ data: p }, { data: s }] = await Promise.all([
    sb.from("profiles").select("id,email,full_name,role,active").eq("id", uid).maybeSingle(),
    sb.from("staff").select("id,position,full_name").eq("profile_id", uid).maybeSingle(),
  ]);
  if (!p || !p.active) redirect("/login?reason=noaccess");
  return { id: p.id, email: p.email, full_name: p.full_name, role: p.role as Role, staffId: s?.id ?? null, position: (s?.position as Me["position"]) ?? null, staffName: s?.full_name ?? null };
});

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

import { cache } from "react";
import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase/server";

export type Role = "admin" | "lead" | "staff";
export type Me = { id: string; email: string; full_name: string; role: Role; staffId: string | null; position: "shelter_staff" | "case_manager" | null; staffName: string | null; awaySince: string | null };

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
  const [{ data: p }, { data: s }, { data: a }] = await Promise.all([
    sb.from("profiles").select("id,email,full_name,role,active").eq("id", uid).maybeSingle(),
    sb.from("staff").select("id,position,full_name").eq("profile_id", uid).maybeSingle(),
    sb.from("account_state").select("last_seen_at,away_since,signout_before").eq("profile_id", uid).maybeSingle(),
  ]);
  // An Admin signed this person out everywhere (lost or shared phone): tokens from before that stop here
  // Checked before the profile: the database hides that too for an old token (app_private.token_ok).
  const iat = Number(data?.claims?.iat ?? 0);
  if (a?.signout_before && iat * 1000 < Date.parse(a.signout_before)) redirect("/ops/lock?out=1");
  if (!p || !p.active) redirect("/login?reason=noaccess");
  // Last seen, at most every 10 minutes: "Since your last shift" on Today counts from it.
  if (!a?.last_seen_at || Date.now() - Date.parse(a.last_seen_at) > 10 * 60_000) await sb.rpc("note_seen", { p_login: false });
  return { id: p.id, email: p.email, full_name: p.full_name, role: p.role as Role, staffId: s?.id ?? null, position: (s?.position as Me["position"]) ?? null, staffName: s?.full_name ?? null, awaySince: a?.away_since ?? null };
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

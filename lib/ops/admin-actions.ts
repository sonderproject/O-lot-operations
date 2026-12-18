"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin, type Role } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

const ROLES: Role[] = ["staff", "lead", "admin"];

/** Admin: make (or renew) an invite for a staff member's email. Returns the token for their personal sign-up link,
 *  which the Admin sends from their own email app (owner, 2026-12-17). */
export async function createInvite(staffId: string | null, emailIn: string, roleIn: string): Promise<{ ok: boolean; msg?: string; token?: string; email?: string }> {
  const me = await requireAdmin();
  const email = String(emailIn ?? "").trim().toLowerCase().slice(0, 200);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, msg: "Enter a valid email." };
  if (staffId && !/^[0-9a-f-]{36}$/.test(staffId)) return { ok: false, msg: "Pick a staff member." };
  const role = ROLES.includes(roleIn as Role) ? (roleIn as Role) : "staff";
  const sb = await supabase();
  const { data: taken } = await sb.from("profiles").select("id").eq("email", email).is("removed_at", null).maybeSingle();
  if (taken) return { ok: false, msg: "That email already has a login." };
  const { data, error } = await sb.from("invites").upsert({ email, role, invited_by: me.id, staff_id: staffId }, { onConflict: "email" }).select("token").single();
  if (error || !data) return { ok: false, msg: "Couldn't save the invite. Try again." };
  revalidatePath("/ops/admin");
  return { ok: true, token: data.token, email };
}

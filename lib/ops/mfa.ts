import type { SupabaseClient } from "@supabase/supabase-js";

// Supabase rejects a code when the challenge and the verify come from different IPs,
// which can happen when the server's outbound IP rotates between the two requests.
// Retry a few times in that case; any other error (a wrong code) is returned at once.
export async function verifyCode(sb: SupabaseClient, factorId: string, code: string) {
  let { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code });
  for (let i = 0; i < 3 && error && /IP address/i.test(error.message); i++) ({ error } = await sb.auth.mfa.challengeAndVerify({ factorId, code }));
  if (error) console.error("sign-in code check failed:", error.message);
  return { error };
}

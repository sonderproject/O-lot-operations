import { NextResponse, type NextRequest } from "next/server";
import { supabase } from "@/lib/supabase/server";

// Invite and password-reset links land here, then go on to set a password.
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const next = req.nextUrl.searchParams.get("next") === "/set-password" ? "/set-password" : "/admin";
  if (code) {
    const sb = await supabase();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, req.nextUrl.origin));
  }
  return NextResponse.redirect(new URL("/login?reason=bad", req.nextUrl.origin));
}

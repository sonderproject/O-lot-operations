import { NextResponse, type NextRequest } from "next/server";
import { supabase } from "@/lib/supabase/server";
import { SEEN_COOKIE, START_COOKIE } from "@/lib/ops/session";

// The idle timer in the browser lands here: sign out and show the locked message.
export async function GET(req: NextRequest) {
  await (await supabase()).auth.signOut();
  const res = NextResponse.redirect(new URL("/login?reason=locked", req.nextUrl.origin));
  res.cookies.delete(START_COOKIE);
  res.cookies.delete(SEEN_COOKIE);
  return res;
}

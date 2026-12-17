import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SEEN_COOKIE, START_COOKIE, sessionVerdict } from "@/lib/ops/session";

const PROTECTED = ["/ops", "/admin"];

export async function middleware(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  // Checked locally against the signing key (no auth-server trip); refreshes an expired token.
  const { data } = await sb.auth.getClaims();
  const user = data?.claims?.sub ? { id: data.claims.sub } : null;
  const path = req.nextUrl.pathname;
  const isProtected = PROTECTED.some((p) => path === p || path.startsWith(p + "/"));
  const to = (where: string) => {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = where;
    const r = NextResponse.redirect(url);
    res.cookies.getAll().forEach((c) => r.cookies.set(c));
    return r;
  };
  if (!user) return isProtected ? to("") : res;

  // Work phones stay on site: lock after 30 idle minutes, end the sign-in after one shift.
  const now = Date.now();
  const start = Number(req.cookies.get(START_COOKIE)?.value) || 0;
  const seen = Number(req.cookies.get(SEEN_COOKIE)?.value) || 0;
  const verdict = sessionVerdict(now, start, seen);
  if (verdict !== "ok") {
    await sb.auth.signOut();
    const r = to(`?reason=${verdict === "idle" ? "locked" : "shift"}`);
    r.cookies.delete(START_COOKIE);
    r.cookies.delete(SEEN_COOKIE);
    return r;
  }
  const opts = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };
  if (!start) res.cookies.set(START_COOKIE, String(now), opts);
  res.cookies.set(SEEN_COOKIE, String(now), opts);
  return res;
}

export const config = { matcher: ["/ops/:path*", "/admin/:path*", "/set-password"] };
